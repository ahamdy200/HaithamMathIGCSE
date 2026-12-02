import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { Calendar, CheckCircle2, Clock, ExternalLink, MessageCircle, UserCheck, Users, X } from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';

const LEVEL_OPTIONS = [
  'Pre-IGCSE (Y6–Y8)',
  'Pre-IGCSE Year 9',
  'OL Edexcel Linear (4MA1)',
  'OL Edexcel Modular (4XMA1)',
  'OL Cambridge (0580 / 0980)',
];

const TIME_SLOTS = [
  { id: '16:00', label: '4:00 PM Cairo', detail: 'Afternoon live slot' },
  { id: '17:30', label: '5:30 PM Cairo', detail: 'Most popular slot' },
  { id: '19:00', label: '7:00 PM Cairo', detail: 'Evening live slot' },
  { id: '20:30', label: '8:30 PM Cairo', detail: 'Late study slot' },
];

export interface DemoBookingRecord {
  id: string;
  name: string;
  phone: string;
  level: string;
  targetDate: string;
  targetDateIso: string;
  timeSlot: string;
  attendeeType: 'student' | 'student_parent';
  notes: string;
  createdAt: string;
}

interface BookFreeDemoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function BookFreeDemoModal({ isOpen, onClose }: BookFreeDemoModalProps) {
  const dateOptions = useMemo(() => {
    const out: { label: string; iso: string }[] = [];
    const base = new Date();
    for (let i = 1; i <= 5; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      out.push({ label, iso });
    }
    return out;
  }, []);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [level, setLevel] = useState(LEVEL_OPTIONS[2]);
  const [targetDateIdx, setTargetDateIdx] = useState(0);
  const [timeSlot, setTimeSlot] = useState(TIME_SLOTS[1].label);
  const [attendeeType, setAttendeeType] = useState<'student' | 'student_parent'>('student_parent');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<DemoBookingRecord | null>(null);

  const resetForm = () => {
    setConfirmed(null);
    setError('');
    setName('');
    setPhone('');
    setNotes('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedDate = dateOptions[targetDateIdx] || dateOptions[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (trimmedName.length < 2) {
      setError('Please enter the student name.');
      return;
    }
    if (trimmedPhone.replace(/\D/g, '').length < 8) {
      setError('Please enter a valid phone / WhatsApp number.');
      return;
    }

    setSubmitting(true);
    const payload: DemoBookingRecord = {
      id: `demo_${Date.now()}`,
      name: trimmedName,
      phone: trimmedPhone,
      level,
      targetDate: selectedDate.label,
      targetDateIso: selectedDate.iso,
      timeSlot,
      attendeeType,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      const res = await fetch(apiUrl('/api/demo-bookings'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const parsed = await safeParseJson<{ success?: boolean; booking?: DemoBookingRecord; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.success) {
        setError(parsed.error || parsed.data?.error || 'Could not save booking. Please try again.');
        return;
      }
      const savedRecord = parsed.data.booking || payload;
      try {
        const existingRaw = localStorage.getItem('mr_haitham_demo_bookings');
        const existing: DemoBookingRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
        localStorage.setItem('mr_haitham_demo_bookings', JSON.stringify([savedRecord, ...existing].slice(0, 20)));
      } catch {
        // ignore storage errors
      }
      setConfirmed(savedRecord);
      try {
        void confetti({ particleCount: 100, spread: 75, origin: { y: 0.5 } });
      } catch {
        // fallback safely if canvas is unavailable
      }
    } catch {
      setError('Network error saving your demo booking. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const configuredWhatsapp = String(
    (import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined) || '201009970992'
  ).replace(/\D/g, '');
  const whatsappText = confirmed
    ? `Hello Mr. Haitham, I booked a Free 30-Min Live Demo (${confirmed.level}) for ${confirmed.name} on ${confirmed.targetDate} at ${confirmed.timeSlot} (${
        confirmed.attendeeType === 'student_parent' ? 'Student & Parent' : 'Student Only'
      }). WhatsApp: ${confirmed.phone}${confirmed.notes ? ` | Notes: ${confirmed.notes}` : ''}`
    : '';
  const whatsappHref = confirmed
    ? `https://wa.me/${configuredWhatsapp}?text=${encodeURIComponent(whatsappText)}`
    : '#';

  const googleCalendarHref = confirmed
    ? (() => {
        const ymd = confirmed.targetDateIso.replace(/-/g, '');
        const slotMap: Record<string, [string, string]> = {
          '4:00 PM Cairo': ['160000', '163000'],
          '5:30 PM Cairo': ['173000', '180000'],
          '7:00 PM Cairo': ['190000', '193000'],
          '8:30 PM Cairo': ['203000', '210000'],
        };
        const [startT, endT] = slotMap[confirmed.timeSlot] || ['173000', '180000'];
        const title = `Free IGCSE Math Live Demo — Mr. Haitham (${confirmed.level})`;
        const details = `Student: ${confirmed.name} | Attendance: ${
          confirmed.attendeeType === 'student_parent' ? 'Student & Parent' : 'Student Only'
        } | Time: ${confirmed.timeSlot}`;
        return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
          title
        )}&dates=${ymd}T${startT}/${ymd}T${endT}&ctz=Africa/Cairo&details=${encodeURIComponent(details)}`;
      })()
    : '#';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Book a Free 30-Minute Live Demo"
    >
      <div
        className="w-full max-w-xl bg-[#F7F6F2] border-2 border-[#C5D6E8] rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#163252] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#7DD3FC]">
              100% Free · 30-Min Interactive Session
            </span>
            <h2 className="text-lg sm:text-xl font-bold math-serif">
              {confirmed ? 'Demo Session Reserved!' : 'Book Your Free Live Demo'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            aria-label="Close booking modal"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {confirmed ? (
            <div className="space-y-5 animate-in zoom-in-95 duration-200">
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#EEF4FA] border border-[#B8CCE0] text-[#163252]">
                <CheckCircle2 size={26} className="shrink-0" />
                <div>
                  <p className="text-sm font-bold">Your live slot request is saved!</p>
                  <p className="text-xs opacity-90">
                    Confirm via WhatsApp or save directly to Google Calendar below.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#D3DFEC] p-4 space-y-2.5 text-xs sm:text-sm">
                <div className="flex justify-between gap-2 border-b border-[#EEF3F9] pb-2">
                  <span className="text-[#5b7797]">Student</span>
                  <span className="font-bold text-[#13294B]">{confirmed.name}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-[#EEF3F9] pb-2">
                  <span className="text-[#5b7797]">Curriculum Track</span>
                  <span className="font-bold text-[#163252]">{confirmed.level}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-[#EEF3F9] pb-2">
                  <span className="text-[#5b7797]">Session Date &amp; Time</span>
                  <span className="font-bold text-[#13294B]">
                    {confirmed.targetDate} · {confirmed.timeSlot}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5b7797]">Attendees</span>
                  <span className="font-bold text-[#13294B]">
                    {confirmed.attendeeType === 'student_parent' ? 'Student & Parent' : 'Student Only'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-3 rounded-2xl bg-[#163252] hover:bg-[#214266] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition shadow-sm"
                >
                  <MessageCircle size={16} /> Confirm on WhatsApp
                </a>
                <a
                  href={googleCalendarHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-3 rounded-2xl bg-white hover:bg-[#EEF4FA] text-[#163252] border-2 border-[#D3DFEC] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition"
                >
                  <Calendar size={16} /> Add Session to Google Calendar <ExternalLink size={13} />
                </a>
              </div>

              <button
                type="button"
                onClick={() => {
                  resetForm();
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl border border-[#C5D6E8] text-xs font-bold text-[#355070] hover:bg-[#EEF3F9] transition"
              >
                Close Window
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#13294B] mb-1">
                    Student Name *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Adam El-Masry"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#C5D6E8] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#163252]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#13294B] mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +20 100 123 4567"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#C5D6E8] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#163252]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Level / IGCSE Track
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setLevel(opt)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                        level === opt
                          ? 'bg-[#163252] text-white border-[#163252]'
                          : 'bg-white text-[#163252] border-[#D3DFEC] hover:bg-[#EEF4FA]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Preferred Day
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {dateOptions.map((d, i) => (
                    <button
                      key={d.iso}
                      type="button"
                      onClick={() => setTargetDateIdx(i)}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition text-center ${
                        targetDateIdx === i
                          ? 'bg-[#163252] text-white border-[#163252]'
                          : 'bg-white text-[#13294B] border-[#D3DFEC] hover:bg-[#EEF4FA]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Preferred Time Slot
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setTimeSlot(slot.label)}
                      className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2.5 ${
                        timeSlot === slot.label
                          ? 'bg-[#EEF4FA] border-[#163252] ring-1 ring-[#163252] text-[#163252]'
                          : 'bg-white border-[#D3DFEC] hover:bg-[#EEF3F9]'
                      }`}
                    >
                      <Clock size={15} className="shrink-0" />
                      <div>
                        <p className="text-xs font-bold">{slot.label}</p>
                        <p className="text-[10px] opacity-75">{slot.detail}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Who Will Attend?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAttendeeType('student')}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      attendeeType === 'student'
                        ? 'bg-[#163252] text-white border-[#163252]'
                        : 'bg-white text-[#13294B] border-[#D3DFEC]'
                    }`}
                  >
                    <UserCheck size={14} /> Student Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttendeeType('student_parent')}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      attendeeType === 'student_parent'
                        ? 'bg-[#163252] text-white border-[#163252]'
                        : 'bg-white text-[#13294B] border-[#D3DFEC]'
                    }`}
                  >
                    <Users size={14} /> Student &amp; Parent
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#13294B] mb-1">
                  Topics / Goals (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Need help with algebraic fractions or choosing between Edexcel Modular and Linear..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#C5D6E8] text-xs focus:outline-none focus:ring-2 focus:ring-[#163252]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-full bg-gradient-to-b from-[#214672] to-[#13294B] text-white text-sm font-bold shadow-[0_4px_0_#0A192F,0_8px_16px_rgba(19,41,75,0.2)] active:translate-y-0.5 transition"
              >
                {submitting ? 'Reserving Demo Slot...' : 'Confirm Free Demo Session'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
