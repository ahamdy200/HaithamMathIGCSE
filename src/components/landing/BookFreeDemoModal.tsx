import { useDialogFocus } from './useDialogFocus';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { CheckCircle2, Clock, MessageCircle, UserCheck, Users, X } from 'lucide-react';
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
    const cairoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(new Date());
    const base = new Date(`${cairoDay}T00:00:00Z`);
    for (let i = 1; i <= 5; i += 1) {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() + i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', {
        timeZone: 'UTC',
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
  const confirmationRef = useRef<HTMLHeadingElement>(null);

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

  const dialogRef = useDialogFocus(isOpen, handleClose);
  useEffect(() => {
    if (confirmed) confirmationRef.current?.focus();
  }, [confirmed]);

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
    ? `Hello Mr. Haitham, I’m following up on my free demo request (${confirmed.id}).`
    : '';
  const whatsappHref = `https://wa.me/${configuredWhatsapp}?text=${encodeURIComponent(whatsappText)}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={handleClose}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Request a Free 30-Minute Live Demo"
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
            <h2 ref={confirmationRef} tabIndex={-1} className="text-lg sm:text-xl font-bold math-serif">
              {confirmed ? 'Demo request received' : 'Request a Free Live Demo'}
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
                  <p className="text-sm font-bold">We’ll confirm your time by WhatsApp.</p>
                  <p className="text-xs opacity-90">
                    The time shown below is your preference.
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
                  <span className="text-[#5b7797]">Preferred Date &amp; Time</span>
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
                  <MessageCircle size={16} /> Follow up on WhatsApp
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
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="demo-student-name" className="block text-xs font-bold text-[#13294B] mb-1">
                    Student Name *
                  </label>
                  <input
                    id="demo-student-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Adam El-Masry"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#C5D6E8] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#163252]"
                  />
                </div>
                <div>
                  <label htmlFor="demo-phone" className="block text-xs font-bold text-[#13294B] mb-1">
                    Phone / WhatsApp *
                  </label>
                  <input
                    id="demo-phone"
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
                <p id="demo-level" className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Level / IGCSE Track
                </p>
                <div role="group" aria-labelledby="demo-level" className="flex flex-wrap gap-1.5">
                  {LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={level === opt}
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
                <p id="demo-day" className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Preferred Day
                </p>
                <div role="group" aria-labelledby="demo-day" className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {dateOptions.map((d, i) => (
                    <button
                      key={d.iso}
                      type="button"
                      aria-pressed={targetDateIdx === i}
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
                <p id="demo-time" className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Preferred Time Slot
                </p>
                <div role="group" aria-labelledby="demo-time" className="grid grid-cols-2 gap-2">
                  {TIME_SLOTS.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      aria-pressed={timeSlot === slot.label}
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
                <p id="demo-attendees" className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Who Will Attend?
                </p>
                <div role="group" aria-labelledby="demo-attendees" className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={attendeeType === 'student'}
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
                    aria-pressed={attendeeType === 'student_parent'}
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
                <label htmlFor="demo-notes" className="block text-xs font-bold text-[#13294B] mb-1">
                  Topics / Goals (Optional)
                </label>
                <textarea
                  id="demo-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Need help with algebraic fractions or choosing between Edexcel Modular and Linear..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#C5D6E8] text-xs focus:outline-none focus:ring-2 focus:ring-[#163252]"
                />
              </div>

              <p className="text-xs text-slate-600">
                Mr. Haitham’s team uses these details to arrange your demo and contact you on
                WhatsApp. You can ask the team to delete your request through the same channel.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-full bg-gradient-to-b from-[#214672] to-[#13294B] text-white text-sm font-bold shadow-[0_4px_0_#0A192F,0_8px_16px_rgba(19,41,75,0.2)] active:translate-y-0.5 transition"
              >
                {submitting ? 'Sending request…' : 'Request a Free Demo'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
