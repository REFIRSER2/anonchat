import { z } from 'zod';

// ─── Board Schemas ──────────────────────────────────

export const createBoardSchema = z.object({
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(50, 'Name must be at most 50 characters')
    .trim(),
  description: z
    .string()
    .max(500, 'Description must be at most 500 characters')
    .trim()
    .optional()
    .default(''),
  iconUrl: z
    .string()
    .url('Invalid icon URL')
    .optional()
    .nullable(),
});

export const updateBoardSchema = z.object({
  name: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(50, 'Name must be at most 50 characters')
    .trim()
    .optional(),
  description: z
    .string()
    .max(500, 'Description must be at most 500 characters')
    .trim()
    .optional(),
  iconUrl: z
    .string()
    .url('Invalid icon URL')
    .optional()
    .nullable(),
  bannerUrl: z
    .string()
    .url('Invalid banner URL')
    .optional()
    .nullable(),
  announcement: z
    .string()
    .max(2000, 'Announcement must be at most 2000 characters')
    .trim()
    .optional()
    .nullable(),
  hotThreshold: z
    .number()
    .int()
    .min(1, 'Hot threshold must be at least 1')
    .max(10000, 'Hot threshold must be at most 10000')
    .optional(),
});

export const boardQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .optional()
    .default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(20),
  search: z
    .string()
    .optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

// ─── Post Schemas ──────────────────────────────────

export const createPostSchema = z.object({
  title: z
    .string()
    .min(1, 'Title is required')
    .max(100, 'Title must be at most 100 characters')
    .trim(),
  content: z
    .string()
    .min(1, 'Content is required')
    .max(50000, 'Content must be at most 50000 characters'),
  password: z
    .string()
    .min(4, 'Password must be at least 4 characters')
    .max(20, 'Password must be at most 20 characters')
    .optional(),
});

export const updatePostSchema = z.object({
  title: z
    .string()
    .min(1, 'Title is required')
    .max(100, 'Title must be at most 100 characters')
    .trim()
    .optional(),
  content: z
    .string()
    .min(1, 'Content is required')
    .max(50000, 'Content must be at most 50000 characters')
    .optional(),
  password: z
    .string()
    .optional(),
});

export const postQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .optional()
    .default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(20),
  filter: z
    .enum(['all', 'hot', 'pinned'])
    .optional()
    .default('all'),
});

export const verifyPasswordSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

// ─── Comment Schemas ──────────────────────────────────

export const createCommentSchema = z.object({
  content: z
    .string()
    .min(1, 'Content is required')
    .max(1000, 'Content must be at most 1000 characters')
    .trim(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .optional()
    .default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(20),
});

// ─── Types ──────────────────────────────────

export type CreateBoardInput = z.infer<typeof createBoardSchema>;
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>;
export type BoardQueryInput = z.infer<typeof boardQuerySchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type PostQueryInput = z.infer<typeof postQuerySchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
