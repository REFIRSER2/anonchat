/** Maximum upload file size in bytes (100 MB) */
export const MAX_FILE_SIZE = 100 * 1024 * 1024;

/** Maximum number of files per multi-file upload */
export const MAX_UPLOAD_FILES = 10;

/** Maximum nickname length */
export const MAX_NICKNAME_LENGTH = 20;

/** Minimum nickname length */
export const MIN_NICKNAME_LENGTH = 2;

/** Maximum room title length */
export const MAX_ROOM_TITLE_LENGTH = 50;

/** Minimum room title length */
export const MIN_ROOM_TITLE_LENGTH = 2;

/** Maximum room description length */
export const MAX_ROOM_DESCRIPTION_LENGTH = 500;

/** Maximum hashtags per room */
export const MAX_HASHTAGS = 10;

/** Default max members per room */
export const DEFAULT_MAX_MEMBERS = 500;

/** Maximum emoji pack name length */
export const MAX_EMOJI_PACK_NAME_LENGTH = 30;

/** Minimum emoji pack name length */
export const MIN_EMOJI_PACK_NAME_LENGTH = 2;

/** Maximum emoji pack description length */
export const MAX_EMOJI_PACK_DESCRIPTION_LENGTH = 200;

/** Maximum emoji name length */
export const MAX_EMOJI_NAME_LENGTH = 30;

/** Default page size for cursor-based pagination */
export const DEFAULT_PAGE_SIZE = 50;

/** Maximum page size for cursor-based pagination */
export const MAX_PAGE_SIZE = 100;

/** Rate limit: messages per minute per user per room */
export const MESSAGE_RATE_LIMIT = 30;

/** Rate limit: API requests per minute per IP */
export const API_RATE_LIMIT = 100;

/** Rate limit: file uploads per minute per user */
export const UPLOAD_RATE_LIMIT = 10;

/** Access token expiration in seconds (15 minutes) */
export const ACCESS_TOKEN_EXPIRY = 15 * 60;

/** Refresh token expiration in seconds (7 days) */
export const REFRESH_TOKEN_EXPIRY = 7 * 24 * 60 * 60;

/** Allowed image MIME types */
export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
] as const;

/** Allowed video MIME types */
export const ALLOWED_VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

/** Allowed file MIME types for general uploads */
export const ALLOWED_FILE_TYPES = [
  ...ALLOWED_IMAGE_TYPES,
  ...ALLOWED_VIDEO_TYPES,
  'application/pdf',
  'application/zip',
  'text/plain',
] as const;
