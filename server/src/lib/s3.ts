import path from 'path';
import fs from 'fs';

// Local storage mode when S3 is not configured
const S3_CONFIGURED = !!(
  process.env.AWS_S3_BUCKET &&
  process.env.AWS_ACCESS_KEY_ID &&
  process.env.AWS_SECRET_ACCESS_KEY
);

const BUCKET_NAME = process.env.AWS_S3_BUCKET || 'anon-chat-media';
// Use __dirname to resolve uploads dir relative to this file (lib/s3.js → ../../uploads = server/uploads),
// so it works regardless of process.cwd() (important for PM2 cluster mode started from project root).
const LOCAL_UPLOAD_DIR = path.resolve(__dirname, '..', '..', 'uploads');

function getServerBaseUrl(): string {
  if (process.env.SERVER_URL) {
    // Strip trailing slashes to prevent double-slash URLs (e.g., "http://host:3001//uploads/...")
    return process.env.SERVER_URL.replace(/\/+$/, '');
  }
  const port = process.env.PORT || '3001';
  return `http://localhost:${port}`;
}

// Ensure local upload directory exists
if (!S3_CONFIGURED) {
  fs.mkdirSync(LOCAL_UPLOAD_DIR, { recursive: true });
  console.log(`[Media] S3 not configured. Using local storage: ${LOCAL_UPLOAD_DIR}`);
}

let s3Client: any = null;
let getSignedUrl: any = null;

async function initS3() {
  if (!S3_CONFIGURED) return;
  const { S3Client, PutObjectCommand: _P, GetObjectCommand: _G } = await import('@aws-sdk/client-s3');
  s3Client = new S3Client({
    region: process.env.AWS_S3_REGION || 'ap-northeast-2',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  });
  const presigner = await import('@aws-sdk/s3-request-presigner');
  getSignedUrl = presigner.getSignedUrl;
}

// Initialize S3 if configured
initS3().catch((err) => {
  console.warn('[Media] Failed to initialize S3:', err.message);
});

export function isLocalMode(): boolean {
  return !S3_CONFIGURED;
}

export function getLocalUploadDir(): string {
  return LOCAL_UPLOAD_DIR;
}

export async function generateUploadUrl(
  key: string,
  contentType: string,
  maxSizeBytes: number = 100 * 1024 * 1024
): Promise<{ uploadUrl: string; key: string; expiresIn: number }> {
  if (!S3_CONFIGURED) {
    // Local mode: return the local upload endpoint URL
    const uploadUrl = `${getServerBaseUrl()}/api/media/upload/${key}`;
    return { uploadUrl, key, expiresIn: 3600 };
  }

  const { PutObjectCommand } = await import('@aws-sdk/client-s3');
  const command = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
    ContentType: contentType,
    ContentLength: maxSizeBytes,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
  return { uploadUrl, key, expiresIn: 3600 };
}

export async function generateDownloadUrl(key: string): Promise<string> {
  if (!S3_CONFIGURED) {
    return `${getServerBaseUrl()}/uploads/${key}`;
  }

  const { GetObjectCommand } = await import('@aws-sdk/client-s3');
  const command = new GetObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });
  return getSignedUrl(s3Client, command, { expiresIn: 3600 });
}

export function getCdnUrl(key: string): string {
  if (!S3_CONFIGURED) {
    return `${getServerBaseUrl()}/uploads/${key}`;
  }

  const cdnDomain = process.env.CDN_URL?.replace(/\/+$/, '');
  if (cdnDomain) {
    return `${cdnDomain}/${key}`;
  }
  return `https://${BUCKET_NAME}.s3.amazonaws.com/${key}`;
}

export { s3Client, BUCKET_NAME };
