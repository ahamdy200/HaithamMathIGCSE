import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  FileText,
  FolderPlus,
  HelpCircle,
  Lock,
  Plus,
  Send,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import type {
  ClassroomClassworkItem,
  CourseMajorFolder,
  GradingSystem,
} from '../../types';

export type CreateClassworkMode = 'homework' | 'quiz' | 'material' | 'video' | 'topic';

interface CreateClassworkModalProps {
  isOpen: boolean;
  mode: CreateClassworkMode;
  courseId: string;
  courseTitle: string;
  topics: CourseMajorFolder[];
  defaultTopicId?: string;
  editingItem?: ClassroomClassworkItem | null;
  onClose: () => void;
  onCreated: (message: string) => void;
}

export const CreateClassworkModal: React.FC<CreateClassworkModalProps> = ({
  isOpen,
  mode,
  courseId,
  courseTitle,
  topics,
  defaultTopicId = '',
  editingItem = null,
  onClose,
  onCreated,
}) => {
  const [activeMode, setActiveMode] = useState<CreateClassworkMode>(mode);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [topicId, setTopicId] = useState(defaultTopicId);
  const [creatingInlineTopic, setCreatingInlineTopic] = useState(false);
  const [inlineTopicName, setInlineTopicName] = useState('');
  const [localTopics, setLocalTopics] = useState<CourseMajorFolder[]>(topics);

  // Marks & Scheduling
  const [maxMarks, setMaxMarks] = useState<number>(mode === 'quiz' ? 10 : 20);
  const [dueDate, setDueDate] = useState('');
  const [gradingSystem, setGradingSystem] = useState<GradingSystem>('edexcel');

  // Attachments & Hidden Model Key
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState('25:00');
  const [hiddenForStudents, setHiddenForStudents] = useState(false);

  // Quiz / Model Answer Key
  const [quizPrompt, setQuizPrompt] = useState('');
  const [modelKeyText, setModelKeyText] = useState('');
  const [modelKeyBase64, setModelKeyBase64] = useState<string | null>(null);
  const [modelKeyFileName, setModelKeyFileName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLocalTopics(topics);
  }, [topics]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setCreatingInlineTopic(false);
    setInlineTopicName('');
    setFileBase64(null);
    setModelKeyBase64(null);
    setModelKeyFileName('');

    if (editingItem) {
      setActiveMode(editingItem.kind === 'quiz' ? 'quiz' : 'homework');
      setTitle(editingItem.title || '');
      setInstructions(editingItem.description || '');
      setTopicId(editingItem.topicId || '');
      setMaxMarks(editingItem.maxMarks || (editingItem.kind === 'quiz' ? 10 : 20));
      setDueDate(editingItem.dueDate ? editingItem.dueDate.slice(0, 16) : '');
      setGradingSystem(editingItem.gradingSystem || 'edexcel');
      setResourceUrl(editingItem.resourceUrl || '');
      setFileName(editingItem.resourceName || '');
      setQuizPrompt(editingItem.description || '');
      setModelKeyText('');
    } else {
      setActiveMode(mode);
      setTitle('');
      setInstructions('');
      setTopicId(defaultTopicId || '');
      setMaxMarks(mode === 'quiz' ? 10 : 20);
      setDueDate('');
      setGradingSystem('edexcel');
      setResourceUrl('');
      setFileName('');
      setVideoDuration('25:00');
      setHiddenForStudents(false);
      setQuizPrompt('');
      setModelKeyText('');
    }
  }, [isOpen, mode, defaultTopicId, editingItem]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const readFileAsDataUrl = (file: File, onLoaded: (b64: string, name: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateInlineTopic = async () => {
    const clean = inlineTopicName.trim();
    if (!clean) return;
    setError('');
    try {
      const res = await fetch(apiUrl(`/api/courses/${courseId}/folders`), {
        method: 'POST',
        headers: educatorAuthHeaders(),
        body: JSON.stringify({ name: clean, hiddenForStudents: false }),
      });
      const parsed = await safeParseJson<any>(res);
      if (!parsed.ok || !parsed.data?.created?.id) {
        setError(parsed.error || parsed.data?.error || 'Could not create topic folder.');
        return;
      }
      const nextFolders: CourseMajorFolder[] = Array.isArray(parsed.data.folders)
        ? parsed.data.folders
        : localTopics;
      setLocalTopics(nextFolders);
      setTopicId(parsed.data.created.id);
      setInlineTopicName('');
      setCreatingInlineTopic(false);
    } catch {
      setError('Network error creating folder.');
    }
  };

  const handleSubmit = async (publishStatus: 'published' | 'draft') => {
    setError('');
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(activeMode === 'topic' ? 'Please enter a folder / topic name.' : 'Please enter a title.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. New Topic Folder
      if (activeMode === 'topic') {
        const res = await fetch(apiUrl(`/api/courses/${courseId}/folders`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            name: cleanTitle,
            hiddenForStudents,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to create folder.');
        onCreated(
          `Created folder "${cleanTitle}" (${hiddenForStudents ? 'Hidden from students' : 'Visible to students'}).`
        );
        onClose();
        return;
      }

      // 2. Homework Assignment (Create or Edit)
      if (activeMode === 'homework') {
        if (editingItem && editingItem.kind === 'homework') {
          const res = await fetch(apiUrl(`/api/assignments/${editingItem.id}`), {
            method: 'PATCH',
            headers: educatorAuthHeaders(),
            body: JSON.stringify({
              title: cleanTitle,
              instructions: instructions.trim(),
              topicId: topicId || '',
              maxMarks: Math.max(0, Number(maxMarks) || 0),
              dueDate,
              gradingSystem,
              status: publishStatus,
              ...(resourceUrl.trim() ? { worksheetPdfUrl: resourceUrl.trim(), worksheetPdfName: fileName || cleanTitle } : {}),
              ...(modelKeyText.trim() ? { modelAnswerKeyText: modelKeyText.trim() } : {}),
            }),
          });
          const parsed = await safeParseJson<any>(res);
          if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to update homework.');
          onCreated(
            publishStatus === 'draft'
              ? `Saved "${cleanTitle}" as Draft.`
              : `Updated & assigned homework "${cleanTitle}".`
          );
          onClose();
          return;
        }

        const res = await fetch(apiUrl('/api/assignments'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            courseId,
            courseTitle,
            title: cleanTitle,
            instructions: instructions.trim(),
            topicId: topicId || '',
            maxMarks: Math.max(0, Number(maxMarks) || 0),
            dueDate,
            gradingSystem,
            status: publishStatus,
            sendNotification: publishStatus === 'published',
            worksheetFileBase64: fileBase64,
            worksheetFileName: fileName,
            worksheetUrl: !fileBase64 ? resourceUrl.trim() : '',
            modelKeyFileBase64: modelKeyBase64,
            modelAnswerKeyTitle: modelKeyFileName || cleanTitle,
            modelAnswerKeyText: modelKeyText.trim(),
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to create homework.');
        onCreated(
          publishStatus === 'draft'
            ? `Saved homework "${cleanTitle}" as Draft (hidden from students until you click Assign).`
            : `Assigned homework "${cleanTitle}" (${maxMarks} marks) & notified students.`
        );
        onClose();
        return;
      }

      // 3. Quiz / Essay (Create or Edit)
      if (activeMode === 'quiz') {
        let uploadedQuizUrl = resourceUrl.trim();
        let uploadedQuizName = fileName;
        if (fileBase64) {
          const upRes = await fetch(apiUrl('/api/lessons/upload'), {
            method: 'POST',
            headers: educatorAuthHeaders(),
            body: JSON.stringify({ fileBase64, fileName: fileName || `${cleanTitle}.pdf`, isModelAnswer: false }),
          });
          const upParsed = await safeParseJson<any>(upRes);
          if (!upParsed.ok) throw new Error(upParsed.error || 'Could not upload quiz sheet.');
          uploadedQuizUrl = upParsed.data?.url || '';
          uploadedQuizName = upParsed.data?.fileName || fileName;
        }

        if (editingItem && editingItem.kind === 'quiz') {
          const res = await fetch(apiUrl(`/api/quizzes/${editingItem.id}`), {
            method: 'PATCH',
            headers: educatorAuthHeaders(),
            body: JSON.stringify({
              title: cleanTitle,
              instructions: instructions.trim(),
              topicId: topicId || '',
              maxMarks: Math.max(1, Number(maxMarks) || 10),
              dueDate,
              status: publishStatus,
              ...(uploadedQuizUrl ? { quizFileUrl: uploadedQuizUrl, quizFileName: uploadedQuizName } : {}),
            }),
          });
          const parsed = await safeParseJson<any>(res);
          if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to update quiz.');
          onCreated(
            publishStatus === 'draft'
              ? `Saved quiz "${cleanTitle}" as Draft.`
              : `Updated & assigned quiz "${cleanTitle}".`
          );
          onClose();
          return;
        }

        const promptText =
          quizPrompt.trim() ||
          instructions.trim() ||
          `Complete the quiz "${cleanTitle}" and submit your full step-by-step working below.`;

        const res = await fetch(apiUrl('/api/quizzes'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            courseId,
            title: cleanTitle,
            kind: 'quiz',
            gradingSystem,
            topicId: topicId || '',
            dueDate,
            status: publishStatus,
            maxMarks: Math.max(1, Number(maxMarks) || 10),
            instructions: instructions.trim() || 'Answer carefully. Mr. Haitham reviews all work before returning marks.',
            quizFileUrl: uploadedQuizUrl,
            quizFileName: uploadedQuizName,
            questions: [
              {
                id: `q_${Date.now()}`,
                type: 'short',
                prompt: promptText,
                correctAnswer: modelKeyText.trim() || undefined,
                marks: Math.max(1, Number(maxMarks) || 10),
              },
            ],
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to create quiz.');
        onCreated(
          publishStatus === 'draft'
            ? `Saved quiz "${cleanTitle}" as Draft.`
            : `Assigned quiz "${cleanTitle}" (${maxMarks} marks) & notified students.`
        );
        onClose();
        return;
      }

      // 4. Study Material (PDF / Link)
      if (activeMode === 'material') {
        if (!fileBase64 && !resourceUrl.trim()) {
          setError('Please upload a file or paste a material link.');
          setSubmitting(false);
          return;
        }
        const res = await fetch(apiUrl(`/api/courses/${courseId}/materials`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: cleanTitle,
            category: 'explain',
            majorFolderId: topicId || 'mf-1',
            subFolderId: 'root',
            fileBase64,
            fileName,
            url: !fileBase64 ? resourceUrl.trim() : undefined,
            hiddenForStudents: publishStatus === 'draft' || hiddenForStudents,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to upload material.');
        onCreated(`Posted study material "${cleanTitle}".`);
        onClose();
        return;
      }

      // 5. Video Lesson
      if (activeMode === 'video') {
        if (!resourceUrl.trim()) {
          setError('Please paste a YouTube or video URL.');
          setSubmitting(false);
          return;
        }
        const res = await fetch(apiUrl(`/api/courses/${courseId}/videos`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: cleanTitle,
            youtubeUrl: resourceUrl.trim(),
            duration: videoDuration.trim() || '25:00',
            majorFolderId: topicId || 'mf-1',
            subFolderId: 'root',
            hiddenForStudents: publishStatus === 'draft' || hiddenForStudents,
          }),
        });
        const parsed = await safeParseJson<any>(res);
        if (!parsed.ok) throw new Error(parsed.error || parsed.data?.error || 'Failed to add video.');
        onCreated(`Added video lesson "${cleanTitle}".`);
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || 'Could not save item.');
    } finally {
      setSubmitting(false);
    }
  };

  const modeMeta: Record<CreateClassworkMode, { label: string; icon: React.ReactNode }> = {
    homework: { label: 'Homework Assignment', icon: <ClipboardList className="w-4 h-4" /> },
    quiz: { label: 'Quiz Assignment', icon: <HelpCircle className="w-4 h-4" /> },
    material: { label: 'Study Material', icon: <BookOpen className="w-4 h-4" /> },
    video: { label: 'Video Lesson', icon: <Video className="w-4 h-4" /> },
    topic: { label: 'New Topic Folder', icon: <FolderPlus className="w-4 h-4" /> },
  };

  const isGradedType = activeMode === 'homework' || activeMode === 'quiz';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={editingItem ? `Edit ${editingItem.title}` : `Create ${modeMeta[activeMode].label}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl border border-[#DCE5F0] shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Google Classroom-style Top Action Header */}
        <div className="bg-[#163252] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
              {modeMeta[activeMode].icon}
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold leading-tight">
                {editingItem ? `Edit ${modeMeta[activeMode].label}` : modeMeta[activeMode].label}
              </h2>
              <p className="text-[11px] text-sky-200">{courseTitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeMode !== 'topic' && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit('draft')}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition disabled:opacity-50"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit('published')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Saving...'
                  : activeMode === 'topic'
                  ? 'Create Folder'
                  : isGradedType
                  ? 'Assign'
                  : 'Post'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body — Google Classroom 2-Column Split (Content Left | Settings Right) */}
        <div className="overflow-y-auto flex-1 bg-[#FAF9F5] p-5">
          {error && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {activeMode === 'topic' ? (
            <div className="max-w-lg mx-auto bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4">
              <div>
                <label htmlFor="gc-topic-name" className="block text-xs font-bold text-[#13294B] mb-1.5">
                  Folder / Topic Name *
                </label>
                <input
                  id="gc-topic-name"
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Unit 1: Quadratics & Factorising"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-sm"
                />
              </div>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!hiddenForStudents}
                  onChange={(e) => setHiddenForStudents(!e.target.checked)}
                />
                <span>Visible to students immediately (recommended)</span>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* LEFT: Main Content (Title, Instructions, Attachments, Model Key) */}
              <div className="lg:col-span-8 space-y-4">
                <div className="bg-white rounded-2xl border border-[#DCE5F0] p-4 sm:p-5 space-y-4">
                  <div>
                    <label htmlFor="gc-title" className="block text-xs font-bold text-[#13294B] mb-1">
                      Title *
                    </label>
                    <input
                      id="gc-title"
                      type="text"
                      autoFocus
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        activeMode === 'homework'
                          ? 'e.g., Sheet 4 — Quadratic Equations'
                          : activeMode === 'quiz'
                          ? 'e.g., Mini Quiz — Completing the Square'
                          : activeMode === 'video'
                          ? 'e.g., Recorded Lesson 4 — Factorising'
                          : 'e.g., Unit 1 Summary Notes PDF'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-sm font-medium"
                    />
                  </div>

                  <div>
                    <label htmlFor="gc-instructions" className="block text-xs font-bold text-[#13294B] mb-1">
                      {activeMode === 'quiz' ? 'Quiz Question / Instructions' : 'Instructions (Optional)'}
                    </label>
                    <textarea
                      id="gc-instructions"
                      rows={3}
                      value={activeMode === 'quiz' ? quizPrompt : instructions}
                      onChange={(e) => {
                        if (activeMode === 'quiz') {
                          setQuizPrompt(e.target.value);
                          setInstructions(e.target.value);
                        } else {
                          setInstructions(e.target.value);
                        }
                      }}
                      placeholder={
                        activeMode === 'quiz'
                          ? 'Enter the question prompt or instructions for students...'
                          : 'Show full working steps and upload clear photos/PDF before the due date...'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-xs leading-relaxed"
                    />
                  </div>

                  {/* Attach PDF / Link / Video */}
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <span className="text-xs font-bold text-[#13294B] flex items-center gap-1.5">
                      {activeMode === 'video' ? <Video className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
                      {activeMode === 'video' ? 'Video URL (YouTube / Vimeo)' : 'Attach Worksheet / File or Link'}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {activeMode !== 'video' && (
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#1B365D]/30 bg-[#EEF4FA] hover:bg-[#dce8f5] text-[#163252] text-xs font-bold cursor-pointer transition">
                          <FileText className="w-3.5 h-3.5" />
                          <span>{fileName ? `Selected: ${fileName}` : 'Upload PDF / Image'}</span>
                          <input
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) readFileAsDataUrl(f, (b64, nm) => {
                                setFileBase64(b64);
                                setFileName(nm);
                              });
                            }}
                          />
                        </label>
                      )}
                      <input
                        type="url"
                        value={resourceUrl}
                        onChange={(e) => setResourceUrl(e.target.value)}
                        placeholder={
                          activeMode === 'video'
                            ? 'https://www.youtube.com/watch?v=...'
                            : 'Or paste PDF / Google Drive link...'
                        }
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white text-xs"
                      />
                      {activeMode === 'video' && (
                        <input
                          type="text"
                          value={videoDuration}
                          onChange={(e) => setVideoDuration(e.target.value)}
                          placeholder="25:00"
                          className="w-24 px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] text-xs"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Teacher-Only Hidden Model Answer Key (Keeps our AI Grader superpower!) */}
                {isGradedType && (
                  <div className="bg-amber-50/60 rounded-2xl border border-amber-200 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-900 inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        Model Answer Key (Teacher-Only · Used by AI Homework Checker)
                      </span>
                      {activeMode === 'homework' && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-[11px] font-bold cursor-pointer hover:bg-amber-100/50 transition">
                          <Upload className="w-3 h-3" />
                          <span>{modelKeyFileName || 'Upload Key PDF'}</span>
                          <input
                            type="file"
                            accept=".pdf,.txt,.md"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) readFileAsDataUrl(f, (b64, nm) => {
                                setModelKeyBase64(b64);
                                setModelKeyFileName(nm);
                              });
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={modelKeyText}
                      onChange={(e) => setModelKeyText(e.target.value)}
                      placeholder="Optional: paste expected final answers / mark scheme steps (strictly hidden from students)..."
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-mono"
                    />
                  </div>
                )}
              </div>

              {/* RIGHT: Google Classroom Settings Sidebar (For, Marks, Due Date, Topic Folder) */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-white rounded-2xl border border-[#DCE5F0] p-4 space-y-4">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      For Class
                    </span>
                    <div className="px-3 py-2 rounded-xl bg-[#EEF4FA] border border-[#DCE5F0] text-xs font-bold text-[#13294B]">
                      {courseTitle} · All Approved Students
                    </div>
                  </div>

                  {isGradedType && (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="gc-marks" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Marks (Points)
                          </label>
                          <input
                            id="gc-marks"
                            type="number"
                            min={0}
                            max={500}
                            value={maxMarks}
                            onChange={(e) => setMaxMarks(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white text-sm font-bold text-[#13294B]"
                          />
                        </div>
                        <div>
                          <label htmlFor="gc-scale" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Grading Scale
                          </label>
                          <select
                            id="gc-scale"
                            value={gradingSystem}
                            onChange={(e) => setGradingSystem(e.target.value as GradingSystem)}
                            className="w-full px-2.5 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] text-xs font-semibold text-[#13294B]"
                          >
                            <option value="edexcel">Edexcel (9-1)</option>
                            <option value="ib">IB (1-7)</option>
                            <option value="marks">Raw Marks</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="gc-due" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Due Date
                        </label>
                        <input
                          id="gc-due"
                          type="datetime-local"
                          value={dueDate}
                          onChange={(e) => setDueDate(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white text-xs font-semibold text-[#13294B]"
                        />
                      </div>
                    </>
                  )}

                  {/* Topic / Folder Picker with inline "+ New Folder" */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label htmlFor="gc-topic-select" className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Topic / Folder
                      </label>
                      <button
                        type="button"
                        onClick={() => setCreatingInlineTopic((v) => !v)}
                        className="text-[11px] font-bold text-[#163252] hover:underline inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" /> New Folder
                      </button>
                    </div>
                    <select
                      id="gc-topic-select"
                      value={topicId}
                      onChange={(e) => setTopicId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] text-xs font-semibold text-[#13294B]"
                    >
                      <option value="">No Topic (Top of Classwork)</option>
                      {localTopics.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} {t.hiddenForStudents ? '(Hidden)' : ''}
                        </option>
                      ))}
                    </select>

                    {creatingInlineTopic && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={inlineTopicName}
                          onChange={(e) => setInlineTopicName(e.target.value)}
                          placeholder="Folder name..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#1B365D]/40 bg-white text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCreateInlineTopic()}
                          className="px-2.5 py-1.5 rounded-lg bg-[#163252] text-white text-xs font-bold"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  {!isGradedType && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 pt-2 border-t border-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!hiddenForStudents}
                        onChange={(e) => setHiddenForStudents(!e.target.checked)}
                      />
                      <span>Visible to students immediately</span>
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
