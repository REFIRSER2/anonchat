import { z } from 'zod';

export const createRoomSchema = z.object({
  title: z
    .string()
    .min(2, 'Title must be at least 2 characters')
    .max(50, 'Title must be at most 50 characters')
    .trim(),
  description: z
    .string()
    .max(500, 'Description must be at most 500 characters')
    .trim()
    .optional()
    .default(''),
  hashtags: z
    .array(z.string().max(30, 'Each hashtag must be at most 30 characters'))
    .max(10, 'Maximum 10 hashtags allowed')
    .optional()
    .default([]),
  maxMembers: z
    .number()
    .int()
    .min(2, 'Minimum 2 members required')
    .max(10000, 'Maximum 10,000 members allowed')
    .optional()
    .default(500),
  isPublic: z
    .boolean()
    .optional()
    .default(true),
  roomType: z
    .enum(['open', 'private', 'dm', 'group'])
    .optional()
    .default('open'),
  logoImageUrl: z
    .string()
    .url('Invalid logo URL')
    .optional()
    .nullable(),
  coverImageUrl: z
    .string()
    .url('Invalid cover URL')
    .optional()
    .nullable(),
  nickname: z
    .string()
    .min(2, 'Nickname must be at least 2 characters')
    .max(20, 'Nickname must be at most 20 characters')
    .trim()
    .optional(),
  profileType: z.enum(['anonymous', 'main']).optional().default('anonymous'),
});

export const updateRoomSchema = z.object({
  title: z
    .string()
    .min(2, 'Title must be at least 2 characters')
    .max(50, 'Title must be at most 50 characters')
    .trim()
    .optional(),
  description: z
    .string()
    .max(500, 'Description must be at most 500 characters')
    .trim()
    .optional(),
  hashtags: z
    .array(z.string().max(30, 'Each hashtag must be at most 30 characters'))
    .max(10, 'Maximum 10 hashtags allowed')
    .optional(),
  maxMembers: z
    .number()
    .int()
    .min(2, 'Minimum 2 members required')
    .max(10000, 'Maximum 10,000 members allowed')
    .optional(),
  isPublic: z
    .boolean()
    .optional(),
  logoImageUrl: z
    .string()
    .url('Invalid logo URL')
    .optional()
    .nullable(),
  coverImageUrl: z
    .string()
    .url('Invalid cover URL')
    .optional()
    .nullable(),
  welcomeMessage: z
    .string()
    .max(1000, 'Welcome message must be at most 1000 characters')
    .trim()
    .optional()
    .nullable(),
  threadAutoDeleteDays: z
    .number()
    .int()
    .min(1, 'Thread auto-delete days must be at least 1')
    .max(365, 'Thread auto-delete days must be at most 365')
    .optional()
    .nullable(),
  slowModeSeconds: z.number().int().min(0).max(300).nullable().optional(),
  memberApproval: z.boolean().optional(),
  chatTheme: z.string().max(20).nullable().optional(),
  chatBgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatMsgBoxColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatTextColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatNicknameColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatTimestampColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatDateDividerColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  chatSystemMsgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
});

export const joinRoomSchema = z.object({
  nickname: z
    .string()
    .min(2, 'Nickname must be at least 2 characters')
    .max(20, 'Nickname must be at most 20 characters')
    .trim()
    .optional(),
  password: z
    .string()
    .optional(),
  profileType: z.enum(['anonymous', 'main']).optional().default('anonymous'),
});

export const updateMemberSchema = z.object({
  role: z
    .enum(['admin', 'member'])
    .optional(),
  isMuted: z
    .boolean()
    .optional(),
  mutedUntil: z
    .string()
    .datetime()
    .optional()
    .nullable(),
  isBanned: z
    .boolean()
    .optional(),
});

export const roomQuerySchema = z.object({
  search: z
    .string()
    .optional(),
  cursor: z
    .string()
    .uuid('Invalid cursor format')
    .optional(),
  limit: z
    .coerce
    .number()
    .int()
    .min(1, 'Limit must be at least 1')
    .max(50, 'Limit must be at most 50')
    .optional(),
  hashtag: z
    .string()
    .optional(),
});

export const membersQuerySchema = z.object({
  cursor: z
    .string()
    .uuid('Invalid cursor format')
    .optional(),
  limit: z
    .coerce
    .number()
    .int()
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .optional(),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type RoomQueryInput = z.infer<typeof roomQuerySchema>;
export type MembersQueryInput = z.infer<typeof membersQuerySchema>;
