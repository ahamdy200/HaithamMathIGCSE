import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { getStore as getNetlifyBlobStore } from '@netlify/blobs';
import {
  isPostgresConfigured,
  savePostgresFile,
  loadPostgresFile,
  deletePostgresFile,
} from './db/postgresStore';

function isNetlifyBlobsConfigured(): boolean {
  return Boolean(
    process.env.NETLIFY ||
      process.env.NETLIFY_LOCAL ||
      process.env.NETLIFY_SERVER_ENTRY === '1' ||
      process.env.NETLIFY_BLOBS_CONTEXT
  );
}

function getBlobsStoreSafe(storeName = 'submission-media') {
  if (!isNetlifyBlobsConfigured()) return null;
  try {
    return getNetlifyBlobStore(storeName);
  } catch {
    return null;
  }
}

export async function saveCourseMaterialFile(
  mediaDir: string,
  fileName: string,
  buf: Buffer
): Promise<void> {
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.writeFileSync(path.join(mediaDir, fileName), buf);
  const blobStore = getBlobsStoreSafe('course-materials');
  if (blobStore) {
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    await blobStore.set(fileName, ab).catch((err: any) => {
      console.warn(`[Netlify Blobs Material Upload Warning] ${fileName}:`, err?.message || err);
    });
  } else if (isPostgresConfigured()) {
    await savePostgresFile(`course-materials/${fileName}`, buf);
  }
}

export async function loadCourseMaterialFile(
  mediaDir: string,
  fileName: string
): Promise<Buffer | null> {
  const localPath = path.resolve(mediaDir, fileName);
  if (localPath.startsWith(path.resolve(mediaDir) + path.sep) && fs.existsSync(localPath)) {
    return fs.readFileSync(localPath);
  }
  const blobStore = getBlobsStoreSafe('course-materials');
  if (blobStore) {
    try {
      const ab = await blobStore.get(fileName, { type: 'arrayBuffer' });
      if (ab && ab.byteLength > 0) {
        const buf = Buffer.from(ab);
        try {
          fs.mkdirSync(mediaDir, { recursive: true });
          fs.writeFileSync(localPath, buf);
        } catch {
          // ignore local /tmp cache write errors
        }
        return buf;
      }
    } catch {
      // ignore blob read errors
    }
  }
  if (isPostgresConfigured()) {
    const pgBuf = await loadPostgresFile(`course-materials/${fileName}`);
    if (pgBuf && pgBuf.length > 0) {
      try {
        fs.mkdirSync(mediaDir, { recursive: true });
        fs.writeFileSync(localPath, pgBuf);
      } catch {
        // ignore local cache write errors
      }
      return pgBuf;
    }
  }
  return null;
}

export interface SubmissionMediaPayload {
  pageImages?: any[];
  fileBase64?: string | null;
  fileMimeType?: string | null;
}

export interface S3MediaConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

let cachedS3Client: any = null;
let cachedS3Key = '';
let cachedS3Module: any = null;

export function getS3MediaConfig(): S3MediaConfig | null {
  const endpoint = String(
    process.env.S3_ENDPOINT || process.env.R2_ENDPOINT || process.env.AWS_ENDPOINT_URL || ''
  ).trim();
  const bucket = String(
    process.env.S3_BUCKET || process.env.R2_BUCKET || process.env.AWS_S3_BUCKET_NAME || ''
  ).trim();
  const region = String(
    process.env.S3_REGION || process.env.R2_REGION || process.env.AWS_REGION || 'auto'
  ).trim();
  const accessKeyId = String(
    process.env.S3_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || ''
  ).trim();
  const secretAccessKey = String(
    process.env.S3_SECRET_ACCESS_KEY ||
      process.env.R2_SECRET_ACCESS_KEY ||
      process.env.AWS_SECRET_ACCESS_KEY ||
      ''
  ).trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint, bucket, region: region || 'auto', accessKeyId, secretAccessKey };
}

export function isS3MediaConfigured(): boolean {
  return getS3MediaConfig() !== null;
}

async function getS3Client(): Promise<{ client: any; bucket: string; sdk: any } | null> {
  const cfg = getS3MediaConfig();
  if (!cfg) return null;
  if (!cachedS3Module) {
    const pkgName = '@aws-sdk/client-s3';
    cachedS3Module = await import(/* @vite-ignore */ pkgName);
  }
  const { S3Client } = cachedS3Module;
  const cacheKey = `${cfg.endpoint}:${cfg.bucket}:${cfg.accessKeyId}`;
  if (!cachedS3Client || cachedS3Key !== cacheKey) {
    cachedS3Client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
      forcePathStyle: false,
    });
    cachedS3Key = cacheKey;
  }
  return { client: cachedS3Client, bucket: cfg.bucket, sdk: cachedS3Module };
}

function safeMediaId(id: string): string {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function s3KeyFor(safeId: string): string {
  return `submissions/${safeId}.json.gz`;
}

function removeLocalMediaFiles(mediaDir: string, safeId: string): void {
  for (const ext of ['.json.gz', '.json']) {
    try {
      const target = path.join(mediaDir, `${safeId}${ext}`);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Save submission media gzip-compressed locally, and when S3/Railway Bucket is configured,
 * upload to S3 and delete the local copy once uploaded so the 500 MB volume is never filled.
 */
export function saveSubmissionMedia(
  mediaDir: string,
  id: string,
  media: SubmissionMediaPayload
): void {
  const safeId = safeMediaId(id);
  if (!safeId) return;
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(media), 'utf-8'), { level: 6 });

  // Write local copy so immediate same-tick readers (e.g. auto-draft queue) never race S3.
  // When S3 is configured, the local copy is deleted as soon as PutObject succeeds.
  fs.mkdirSync(mediaDir, { recursive: true });
  const gzPath = path.join(mediaDir, `${safeId}.json.gz`);
  const legacyPath = path.join(mediaDir, `${safeId}.json`);
  fs.writeFileSync(gzPath, compressed);
  if (fs.existsSync(legacyPath)) {
    try {
      fs.unlinkSync(legacyPath);
    } catch {
      // ignore cleanup errors
    }
  }

  const blobStore = getBlobsStoreSafe();
  if (blobStore) {
    const payloadBuffer = compressed.buffer.slice(
      compressed.byteOffset,
      compressed.byteOffset + compressed.byteLength
    ) as ArrayBuffer;
    void blobStore
      .set(s3KeyFor(safeId), payloadBuffer)
      .then(() => {
        if (!isS3MediaConfigured()) removeLocalMediaFiles(mediaDir, safeId);
      })
      .catch((err: any) => {
        console.warn(`[Netlify Blobs Upload Warning] ${safeId}:`, err?.message || err);
      });
  }

  if (isS3MediaConfigured()) {
    void getS3Client()
      .then(async (s3) => {
        if (!s3) return;
        const { PutObjectCommand } = s3.sdk;
        await s3.client.send(
          new PutObjectCommand({
            Bucket: s3.bucket,
            Key: s3KeyFor(safeId),
            Body: compressed,
            ContentType: 'application/json',
            ContentEncoding: 'gzip',
          })
        );
        removeLocalMediaFiles(mediaDir, safeId);
      })
      .catch((err) => {
        console.warn(`[S3 Media Upload Warning] ${safeId}:`, err?.message || err);
      });
  } else if (!blobStore && isPostgresConfigured()) {
    void savePostgresFile(s3KeyFor(safeId), compressed);
  }
}

/** Load submission media from compressed (.json.gz) or legacy uncompressed (.json) local storage. */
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

/** Load submission media from local cache first, falling back to S3/Railway Bucket (and hydrating local cache). */
export async function loadSubmissionMediaAsync(
  mediaDir: string,
  id: string
): Promise<SubmissionMediaPayload | null> {
  const local = loadSubmissionMedia(mediaDir, id);
  if (local) return local;

  const safeId = safeMediaId(id);
  const blobStore = getBlobsStoreSafe();
  if (safeId && blobStore) {
    try {
      const ab = await blobStore.get(s3KeyFor(safeId), { type: 'arrayBuffer' });
      if (ab && ab.byteLength > 0) {
        const buf = Buffer.from(ab);
        const raw =
          buf[0] === 0x1f && buf[1] === 0x8b
            ? zlib.gunzipSync(buf).toString('utf-8')
            : buf.toString('utf-8');
        return JSON.parse(raw) as SubmissionMediaPayload;
      }
    } catch {
      // fall through to S3
    }
  }

  const s3 = isS3MediaConfigured() ? await getS3Client() : null;
  if (safeId && s3) {
    try {
      const { GetObjectCommand } = s3.sdk;
      const resp = await s3.client.send(
        new GetObjectCommand({
          Bucket: s3.bucket,
          Key: s3KeyFor(safeId),
        })
      );
      const bytes = await resp.Body?.transformToByteArray();
      if (bytes && bytes.length > 0) {
        const buf = Buffer.from(bytes);
        const raw =
          buf[0] === 0x1f && buf[1] === 0x8b
            ? zlib.gunzipSync(buf).toString('utf-8')
            : buf.toString('utf-8');
        return JSON.parse(raw) as SubmissionMediaPayload;
      }
    } catch {
      // fall through to Postgres
    }
  }

  if (safeId && isPostgresConfigured()) {
    try {
      const buf = await loadPostgresFile(s3KeyFor(safeId));
      if (buf && buf.length > 0) {
        const raw =
          buf[0] === 0x1f && buf[1] === 0x8b
            ? zlib.gunzipSync(buf).toString('utf-8')
            : buf.toString('utf-8');
        const parsed = JSON.parse(raw) as SubmissionMediaPayload;
        try {
          fs.mkdirSync(mediaDir, { recursive: true });
          fs.writeFileSync(path.join(mediaDir, `${safeId}.json.gz`), buf);
        } catch {
          // ignore cache write errors
        }
        return parsed;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function deleteSubmissionMedia(mediaDir: string, id: string): void {
  const safeId = safeMediaId(id);
  if (!safeId) return;

  const blobStore = getBlobsStoreSafe();
  if (blobStore) {
    void blobStore.delete(s3KeyFor(safeId)).catch(() => {
      // ignore Netlify Blobs delete errors
    });
  }

  if (isS3MediaConfigured()) {
    void getS3Client()
      .then(async (s3) => {
        if (!s3) return;
        const { DeleteObjectCommand } = s3.sdk;
        await s3.client.send(
          new DeleteObjectCommand({
            Bucket: s3.bucket,
            Key: s3KeyFor(safeId),
          })
        );
      })
      .catch(() => {
        // ignore S3 delete errors
      });
  }

  if (!blobStore && !isS3MediaConfigured() && isPostgresConfigured()) {
    void deletePostgresFile(s3KeyFor(safeId));
  }

  removeLocalMediaFiles(mediaDir, safeId);
}

/** Back up existing local submission media files to S3/Railway Bucket on startup when S3 is enabled. */
export async function syncLocalMediaToS3(mediaDir: string): Promise<number> {
  const s3 = isS3MediaConfigured() ? await getS3Client() : null;
  if (!s3 || !fs.existsSync(mediaDir)) return 0;
  const { PutObjectCommand } = s3.sdk;
  let uploaded = 0;
  for (const name of fs.readdirSync(mediaDir)) {
    const match = name.match(/^([a-zA-Z0-9_-]+)\.(json\.gz|json)$/);
    if (!match) continue;
    const safeId = match[1];
    const full = path.join(mediaDir, name);
    try {
      const rawBuf = fs.readFileSync(full);
      const gzBuf = name.endsWith('.gz')
        ? rawBuf
        : zlib.gzipSync(rawBuf, { level: 6 });
      await s3.client.send(
        new PutObjectCommand({
          Bucket: s3.bucket,
          Key: s3KeyFor(safeId),
          Body: gzBuf,
          ContentType: 'application/json',
          ContentEncoding: 'gzip',
        })
      );
      removeLocalMediaFiles(mediaDir, safeId);
      uploaded += 1;
    } catch {
      // continue syncing remaining files
    }
  }
  return uploaded;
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
    s3Configured: isS3MediaConfigured(),
    s3Bucket: getS3MediaConfig()?.bucket || null,
    netlifyBlobsConfigured: isNetlifyBlobsConfigured(),
  };
}
