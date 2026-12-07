import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

export interface SubmissionMediaPayload {
  pageImages?: any[];
  fileBase64?: string | null;
  fileMimeType?: string | null;
}

function safeMediaId(id: string): string {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

/** Save submission media gzip-compressed to conserve disk space while removing any stale uncompressed copy. */
export function saveSubmissionMedia(
  mediaDir: string,
  id: string,
  media: SubmissionMediaPayload
): void {
  const safeId = safeMediaId(id);
  if (!safeId) return;
  fs.mkdirSync(mediaDir, { recursive: true });
  const gzPath = path.join(mediaDir, `${safeId}.json.gz`);
  const legacyPath = path.join(mediaDir, `${safeId}.json`);
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(media), 'utf-8'), { level: 6 });
  fs.writeFileSync(gzPath, compressed);
  if (fs.existsSync(legacyPath)) {
    try {
      fs.unlinkSync(legacyPath);
    } catch {
      // ignore cleanup errors
    }
  }
}

/** Load submission media from compressed (.json.gz) or legacy uncompressed (.json) storage. */
export function loadSubmissionMedia(
  mediaDir: string,
  id: string
): SubmissionMediaPayload | null {
  try {
    const safeId = safeMediaId(id);
    if (!safeId) return null;
    const gzPath = path.join(mediaDir, `${safeId}.json.gz`);
    if (fs.existsSync(gzPath)) {
      const raw = zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf-8');
      return JSON.parse(raw);
    }
    const legacyPath = path.join(mediaDir, `${safeId}.json`);
    if (fs.existsSync(legacyPath)) {
      return JSON.parse(fs.readFileSync(legacyPath, 'utf-8'));
    }
    return null;
  } catch {
    return null;
  }
}

export function deleteSubmissionMedia(mediaDir: string, id: string): void {
  const safeId = safeMediaId(id);
  if (!safeId) return;
  for (const ext of ['.json.gz', '.json']) {
    try {
      const target = path.join(mediaDir, `${safeId}${ext}`);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore cleanup errors
    }
  }
}

/** Compute storage footprint (bytes) across portal-state.json and submission media files. */
export function computeDataStorageFootprint(dataDir: string, stateFile: string, mediaDir: string) {
  let stateBytes = 0;
  try {
    if (fs.existsSync(stateFile)) stateBytes = fs.statSync(stateFile).size;
  } catch {
    // ignore
  }

  let mediaFiles = 0;
  let mediaBytes = 0;
  try {
    if (fs.existsSync(mediaDir)) {
      for (const name of fs.readdirSync(mediaDir)) {
        const full = path.join(mediaDir, name);
        try {
          const st = fs.statSync(full);
          if (st.isFile()) {
            mediaFiles += 1;
            mediaBytes += st.size;
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    dataDir,
    stateBytes,
    mediaFiles,
    mediaBytes,
    totalTrackedBytes: stateBytes + mediaBytes,
  };
}
