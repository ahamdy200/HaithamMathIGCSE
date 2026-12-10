import React, { useRef, useState } from 'react';
import { ExternalLink, FileCheck2, FileText, Link as LinkIcon, Lock, Upload, X } from 'lucide-react';
import { apiUrl, safeParseJson } from '../utils/apiBase';
import { educatorAuthHeaders } from '../utils/educatorApi';

export const HAITHAM_LOGO_SRC = `${import.meta.env.BASE_URL}assets/haitham-logo.png?v=3`;

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function openProtectedOrDirectFile(url: string) {
  if (!url) return;
  if (url.startsWith('/api/course-materials/file/lesson_key_')) {
    const res = await fetch(apiUrl(url), { headers: educatorAuthHeaders() });
    if (!res.ok) throw new Error('Unable to open protected model answer file.');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }
  const target = url.startsWith('/api/') ? apiUrl(url) : url;
  window.open(target, '_blank', 'noopener,noreferrer');
}

export interface FileOrLinkFieldProps {
  label: string;
  url: string;
  fileName: string;
  isModelAnswer?: boolean;
  placeholder?: string;
  onChange: (nextUrl: string, nextFileName: string) => void;
  onError: (msg: string) => void;
}

export const FileOrLinkField: React.FC<FileOrLinkFieldProps> = ({
  label,
  url,
  fileName,
  isModelAnswer = false,
  placeholder = 'https://... or upload PDF/file',
  onChange,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      onError('File exceeds the 20 MB upload limit.');
      return;
    }
    setUploading(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
    try {
      const headers = new Headers(educatorAuthHeaders());
      headers.set('Content-Type', 'application/octet-stream');
      headers.set('X-File-Name', encodeURIComponent(file.name));
      headers.set('X-Is-Model-Answer', isModelAnswer ? '1' : '0');

      const res = await fetch(apiUrl('/api/lessons/upload'), {
        method: 'POST',
        headers,
        body: file,
        signal: controller.signal,
      });
      const parsed = await safeParseJson<{ url?: string; fileName?: string; error?: string }>(res);
      if (!parsed.ok || !parsed.data?.url) {
        if (res.status === 504 || res.status === 413) {
          throw new Error('Upload timed out or file is too large for web upload. Please use a smaller/compressed PDF (under 6 MB).');
        }
        throw new Error(parsed.error || parsed.data?.error || 'Upload failed.');
      }
      onChange(String(parsed.data.url), String(parsed.data.fileName || file.name));
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        onError('Upload timed out. Please check your connection or compress the PDF under 6 MB.');
      } else {
        onError(err?.message || 'Could not upload file.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setUploading(false);
    }
  };

  const isUploadedInternal = url.startsWith('/api/course-materials/file/');

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
          {isModelAnswer ? (
            <Lock className="w-3.5 h-3.5 text-amber-600" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-[#1B365D]" />
          )}
          <span>{label}</span>
          {isModelAnswer && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
              Teacher Only
            </span>
          )}
        </label>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.txt,.md"
          onChange={handleFilePick}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#eef4fa] hover:bg-[#dfe9f5] text-[#163252] text-[11px] font-semibold border border-[#c5d6e8] transition disabled:opacity-60"
        >
          <Upload className="w-3 h-3" />
          {uploading ? 'Uploading...' : 'Upload PDF / File'}
        </button>
      </div>

      {isUploadedInternal ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold text-emerald-900 truncate">
              {fileName || 'Uploaded File'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void openProtectedOrDirectFile(url).catch((err) =>
                  onError(err?.message || 'Failed to open file.')
                );
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-50 text-[11px] font-semibold"
            >
              <ExternalLink className="w-3 h-3" />
              Open
            </button>
            <button
              type="button"
              onClick={() => onChange('', '')}
              title="Remove uploaded file"
              className="p-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <LinkIcon className="w-3.5 h-3.5 text-gray-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={url}
            onChange={(e) => onChange(e.target.value, '')}
            placeholder={placeholder}
            className="w-full ps-8 pe-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-800 bg-white focus:outline-none focus:border-[#1B365D] focus:ring-2 focus:ring-[#1B365D]/10"
          />
        </div>
      )}
    </div>
  );
};
