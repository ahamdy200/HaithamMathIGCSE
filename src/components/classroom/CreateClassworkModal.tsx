import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderPlus,
  HelpCircle,
  Link2,
  Loader2,
  Lock,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { apiUrl, safeParseJson } from '../../utils/apiBase';
import { educatorAuthHeaders } from '../../utils/educatorApi';
import type {
  ClassroomAttachment,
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

const ACCEPTED_ATTACHMENT_EXTS =
  '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md';

function normalizeExternalLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function getLinkHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Link';
  }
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

  // Video URL & Visibility
  const [videoUrl, setVideoUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState('25:00');
  const [hiddenForStudents, setHiddenForStudents] = useState(false);

  // Unified Attachments (Files & Links)
  const [attachments, setAttachments] = useState<ClassroomAttachment[]>([]);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [linkNameDraft, setLinkNameDraft] = useState('');
  const [uploadingAttachments, setUploadingAttachments] = useState(false);

  // Quiz / Model Answer Key
  const [quizPrompt, setQuizPrompt] = useState('');
  const [modelKeyText, setModelKeyText] = useState('');
  const [modelKeyBase64, setModelKeyBase64] = useState<string | null>(null);
  const [modelKeyFileName, setModelKeyFileName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLocalTopics(topics);
  }, [topics]);

  useEffect(() => {
    if (!showAttachmentMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setShowAttachmentMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showAttachmentMenu]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setCreatingInlineTopic(false);
    setInlineTopicName('');
    setShowAttachmentMenu(false);
    setShowLinkInput(false);
    setLinkUrlDraft('');
    setLinkNameDraft('');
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
      setVideoUrl('');
      setQuizPrompt(editingItem.description || '');
      setModelKeyText('');

      if (Array.isArray(editingItem.attachments) && editingItem.attachments.length > 0) {
        setAttachments(editingItem.attachments);
      } else if (editingItem.resourceUrl) {
        setAttachments([
          {
            id: `att_existing_${editingItem.id}`,
            type: editingItem.resourceUrl.startsWith('/api/course-materials/file/') ? 'file' : 'link',
            name: editingItem.resourceName || editingItem.title || 'Attached Resource',
            url: editingItem.resourceUrl,
          },
        ]);
      } else {
        setAttachments([]);
      }
    } else {
      setActiveMode(mode);
      setTitle('');
      setInstructions('');
      setTopicId(defaultTopicId || '');
      setMaxMarks(mode === 'quiz' ? 10 : 20);
      setDueDate('');
      setGradingSystem('edexcel');
      setVideoUrl('');
      setVideoDuration('25:00');
      setHiddenForStudents(false);
      setAttachments([]);
      setQuizPrompt('');
      setModelKeyText('');
    }
  }, [isOpen, mode, defaultTopicId, editingItem]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showAttachmentMenu) {
          setShowAttachmentMenu(false);
        } else if (showLinkInput) {
          setShowLinkInput(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, showAttachmentMenu, showLinkInput]);

  if (!isOpen) return null;

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read file.'));
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });

  const handleUploadAttachmentFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setShowAttachmentMenu(false);
    setUploadingAttachments(true);
    try {
      const uploaded: ClassroomAttachment[] = [];
      for (const file of Array.from(files)) {
        const b64 = await readFileAsDataUrl(file);
        const upRes = await fetch(apiUrl('/api/lessons/upload'), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            fileBase64: b64,
            fileName: file.name,
            isModelAnswer: false,
          }),
        });
        const upParsed = await safeParseJson<any>(upRes);
        if (!upParsed.ok || !upParsed.data?.url) {
          throw new Error(upParsed.error || upParsed.data?.error || `Failed to upload "${file.name}".`);
        }
        uploaded.push({
          id: `att_file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          type: 'file',
          name: upParsed.data.fileName || file.name,
          url: upParsed.data.url,
          size: upParsed.data.size || undefined,
        });
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err: any) {
      setError(err?.message || 'Could not upload attachment.');
    } finally {
      setUploadingAttachments(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddLinkAttachment = () => {
    setError('');
    const safeUrl = normalizeExternalLink(linkUrlDraft);
    if (!safeUrl) {
      setError('Please enter a valid link (e.g., https://drive.google.com/... or https://...).');
      return;
    }
    const cleanName = linkNameDraft.trim() || getLinkHostname(safeUrl);
    setAttachments((prev) => [
      ...prev,
      {
        id: `att_link_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'link',
        name: cleanName,
        url: safeUrl,
      },
    ]);
    setLinkUrlDraft('');
    setLinkNameDraft('');
    setShowLinkInput(false);
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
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
    if (uploadingAttachments) {
      setError('Please wait for your attachment upload to finish.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError(activeMode === 'topic' ? 'Please enter a folder / topic name.' : 'Please enter a title.');
      return;
    }

    setSubmitting(true);
    try {
      const primaryAttachment = attachments[0] || null;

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
              attachments,
              ...(attachments.length === 0 ? { worksheetPdfUrl: '', worksheetPdfName: '' } : {}),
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
            attachments,
            worksheetUrl: primaryAttachment?.type === 'link' ? primaryAttachment.url : '',
            worksheetFileName: primaryAttachment ? primaryAttachment.name : '',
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
        let uploadedModelKeyUrl: string | undefined;
        let uploadedModelKeyName: string | undefined;
        if (modelKeyBase64) {
          const upKeyRes = await fetch(apiUrl('/api/lessons/upload'), {
            method: 'POST',
            headers: educatorAuthHeaders(),
            body: JSON.stringify({
              fileBase64: modelKeyBase64,
              fileName: modelKeyFileName || `${cleanTitle}_model_key.pdf`,
              isModelAnswer: true,
            }),
          });
          const upKeyParsed = await safeParseJson<any>(upKeyRes);
          if (!upKeyParsed.ok || !upKeyParsed.data?.url) {
            throw new Error(upKeyParsed.error || upKeyParsed.data?.error || 'Failed to upload quiz model answer.');
          }
          uploadedModelKeyUrl = upKeyParsed.data.url;
          uploadedModelKeyName = upKeyParsed.data.fileName || modelKeyFileName || 'Model Answer Key';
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
              attachments,
              quizFileUrl: primaryAttachment ? primaryAttachment.url : '',
              quizFileName: primaryAttachment ? primaryAttachment.name : '',
              ...(uploadedModelKeyUrl
                ? { quizModelAnswerUrl: uploadedModelKeyUrl, quizModelAnswerFileName: uploadedModelKeyName }
                : {}),
              ...(modelKeyText.trim() ? { quizModelAnswer: modelKeyText.trim() } : {}),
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
            attachments,
            quizFileUrl: primaryAttachment ? primaryAttachment.url : '',
            quizFileName: primaryAttachment ? primaryAttachment.name : '',
            quizModelAnswerUrl: uploadedModelKeyUrl,
            quizModelAnswerFileName: uploadedModelKeyName,
            quizModelAnswer: modelKeyText.trim(),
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

      // 4. Study Material (Files / Links)
      if (activeMode === 'material') {
        if (attachments.length === 0) {
          setError('Click "Add attachment" to upload a file or add a link.');
          setSubmitting(false);
          return;
        }
        const res = await fetch(apiUrl(`/api/courses/${courseId}/materials`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: cleanTitle,
            description: instructions.trim(),
            category: 'explain',
            majorFolderId: topicId || 'mf-1',
            subFolderId: 'root',
            url: primaryAttachment?.url || '',
            fileName: primaryAttachment?.name || cleanTitle,
            attachments,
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
        const safeVideo = normalizeExternalLink(videoUrl);
        if (!safeVideo) {
          setError('Please paste a valid YouTube or video URL.');
          setSubmitting(false);
          return;
        }
        const res = await fetch(apiUrl(`/api/courses/${courseId}/videos`), {
          method: 'POST',
          headers: educatorAuthHeaders(),
          body: JSON.stringify({
            title: cleanTitle,
            description: instructions.trim(),
            youtubeUrl: safeVideo,
            duration: videoDuration.trim() || '25:00',
            majorFolderId: topicId || 'mf-1',
            subFolderId: 'root',
            attachments,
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
      className="w-full min-h-[calc(100vh-160px)] bg-white rounded-2xl border border-[#DCE5F0] shadow-sm overflow-hidden flex flex-col"
      aria-label={editingItem ? `Edit ${editingItem.title}` : `Create ${modeMeta[activeMode].label}`}
    >
      {/* Full-Page Top Action Header */}
      <div className="bg-[#163252] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Classwork</span>
          </button>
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
              disabled={submitting || uploadingAttachments}
              onClick={() => void handleSubmit('draft')}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition disabled:opacity-50"
            >
              Save Draft
            </button>
          )}
          <button
            type="button"
            disabled={submitting || uploadingAttachments}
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
        </div>
      </div>

      {/* Full-Page Body — Google Classroom 2-Column Split (Content Left | Settings Right) */}
      <div className="flex-1 bg-[#FAF9F5] p-5 sm:p-6">
        {error && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {activeMode === 'topic' ? (
          <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#DCE5F0] p-6 space-y-4">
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Main Content (Title, Instructions, Video URL, Add Attachment, Model Key) */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4">
                <div>
                  <label htmlFor="gc-title" className="block text-xs font-bold text-[#13294B] mb-1.5">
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
                  <label htmlFor="gc-instructions" className="block text-xs font-bold text-[#13294B] mb-1.5">
                    {activeMode === 'quiz' ? 'Quiz Question / Instructions' : 'Instructions (Optional)'}
                  </label>
                  <textarea
                    id="gc-instructions"
                    rows={4}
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

                {/* Dedicated Video URL field when creating a Video Lesson */}
                {activeMode === 'video' && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label htmlFor="gc-video-url" className="text-xs font-bold text-[#13294B] flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5 text-rose-600" />
                      <span>Video URL (YouTube / Vimeo) *</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="gc-video-url"
                        type="url"
                        value={videoUrl}
                        onChange={(e) => setVideoUrl(e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-xs"
                      />
                      <input
                        type="text"
                        value={videoDuration}
                        onChange={(e) => setVideoDuration(e.target.value)}
                        placeholder="25:00"
                        aria-label="Video duration"
                        className="w-24 px-3 py-2.5 rounded-xl border border-[#DCE5F0] bg-[#FAF9F5] focus:bg-white focus:border-[#1B365D] outline-none text-xs text-center font-medium"
                      />
                    </div>
                  </div>
                )}

                {/* Unified Google Classroom-style Attachments Area (Link or File) */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  {/* Hidden Multi-File Input */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={ACCEPTED_ATTACHMENT_EXTS}
                    className="hidden"
                    onChange={(e) => void handleUploadAttachmentFiles(e.target.files)}
                  />

                  {/* Attached Files & Links List */}
                  {attachments.length > 0 && (
                    <div className="space-y-2">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FAF9F5] border border-[#DCE5F0] hover:border-[#1B365D]/40 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                att.type === 'link'
                                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                  : 'bg-[#EEF4FA] text-[#163252] border border-[#DCE5F0]'
                              }`}
                            >
                              {att.type === 'link' ? (
                                <Link2 className="w-4 h-4" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#13294B] truncate">{att.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {att.type === 'link'
                                  ? att.url
                                  : `Uploaded file${att.size ? ` · ${att.size}` : ''}`}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={att.url.startsWith('/api/') ? apiUrl(att.url) : att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open attachment"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#163252] hover:bg-white transition"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRemoveAttachment(att.id)}
                              title="Remove attachment"
                              aria-label={`Remove ${att.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Add Link Form (opens when user picks "Link") */}
                  {showLinkInput && (
                    <div className="p-3.5 rounded-xl bg-[#F4F8FC] border border-[#1B365D]/25 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#13294B] inline-flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 text-sky-700" />
                          Add Link Attachment
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowLinkInput(false);
                            setLinkUrlDraft('');
                            setLinkNameDraft('');
                          }}
                          className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
                          aria-label="Cancel link attachment"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="url"
                          autoFocus
                          value={linkUrlDraft}
                          onChange={(e) => setLinkUrlDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddLinkAttachment();
                            }
                          }}
                          placeholder="Paste URL (e.g., https://drive.google.com/... or website link)"
                          className="sm:col-span-7 px-3 py-2 rounded-xl border border-[#DCE5F0] bg-white focus:border-[#1B365D] outline-none text-xs"
                        />
                        <input
                          type="text"
                          value={linkNameDraft}
                          onChange={(e) => setLinkNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddLinkAttachment();
                            }
                          }}
                          placeholder="Title (optional)"
                          className="sm:col-span-3 px-3 py-2 rounded-xl border border-[#DCE5F0] bg-white focus:border-[#1B365D] outline-none text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddLinkAttachment}
                          className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#163252] hover:bg-[#0f243d] text-white text-xs font-bold transition"
                        >
                          Add Link
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Prominent "Add attachment" Button + Dropdown Menu (Upload File | Add Link) */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div ref={attachMenuRef} className="relative">
                      <button
                        type="button"
                        disabled={uploadingAttachments}
                        onClick={() => setShowAttachmentMenu((v) => !v)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#1B365D]/30 bg-[#EEF4FA] hover:bg-[#dce8f5] text-[#163252] text-xs font-bold transition cursor-pointer disabled:opacity-60"
                      >
                        {uploadingAttachments ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Paperclip className="w-4 h-4" />
                        )}
                        <span>{uploadingAttachments ? 'Uploading file...' : 'Add attachment'}</span>
                      </button>

                      {showAttachmentMenu && (
                        <div className="absolute left-0 mt-1.5 w-52 bg-white rounded-xl border border-[#DCE5F0] shadow-xl z-30 py-1.5 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => {
                              setShowAttachmentMenu(false);
                              fileInputRef.current?.click();
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#13294B] hover:bg-[#EEF4FA] flex items-center gap-2.5 transition"
                          >
                            <Upload className="w-4 h-4 text-[#163252]" />
                            <div>
                              <div className="font-bold">Upload file</div>
                              <div className="text-[10px] text-slate-500">PDF, image, Word, Excel, PPT</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowAttachmentMenu(false);
                              setShowLinkInput(true);
                            }}
                            className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#13294B] hover:bg-[#EEF4FA] flex items-center gap-2.5 transition"
                          >
                            <Link2 className="w-4 h-4 text-sky-700" />
                            <div>
                              <div className="font-bold">Add link</div>
                              <div className="text-[10px] text-slate-500">Google Drive, website, video URL</div>
                            </div>
                          </button>
                        </div>
                      )}
                    </div>

                    <span className="text-[11px] text-slate-500">
                      Attach worksheets, PDFs, images, or links ({attachments.length} attached)
                    </span>
                  </div>
                </div>
              </div>

              {/* Teacher-Only Hidden Model Answer Key (Keeps our AI Grader superpower!) */}
              {isGradedType && (
                <div className="bg-amber-50/60 rounded-2xl border border-amber-200 p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-amber-900 inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        Model Answer Key (Teacher-Only · Used by AI Auto-Correct)
                      </span>
                      {editingItem?.hasModelKey && !modelKeyBase64 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Key Saved
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-[11px] font-bold cursor-pointer hover:bg-amber-100/50 transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{modelKeyFileName || 'Upload Model Answer (PDF / Image)'}</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.xlsx,.xls,.csv"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void readFileAsDataUrl(f).then((b64) => {
                                setModelKeyBase64(b64);
                                setModelKeyFileName(f.name);
                              });
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {modelKeyFileName && (
                        <button
                          type="button"
                          onClick={() => {
                            setModelKeyBase64(null);
                            setModelKeyFileName('');
                          }}
                          title="Remove selected key file"
                          aria-label="Remove selected key file"
                          className="p-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-red-50 hover:text-red-700 transition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={modelKeyText}
                    onChange={(e) => setModelKeyText(e.target.value)}
                    placeholder={
                      activeMode === 'quiz'
                        ? 'Optional: paste quiz answers / mark scheme steps (e.g. Q1: B, Q2: x = 4...) or upload a Model Answer PDF above (strictly hidden from students)...'
                        : 'Optional: paste expected final answers / mark scheme steps (strictly hidden from students)...'
                    }
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-mono"
                  />
                </div>
              )}
            </div>

            {/* RIGHT: Google Classroom Settings Sidebar (For, Marks, Due Date, Topic Folder) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-2xl border border-[#DCE5F0] p-5 space-y-4">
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
  );
};
