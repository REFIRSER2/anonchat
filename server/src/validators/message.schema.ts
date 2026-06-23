import { z } from 'zod';

export const messageTypeEnum = z.enum([
  'text',
  'image',
  'video',
  'file',
  'emoji',
  'system',
]);

export const sendMessageSchema = z.object({
  roomId: z
    .string()
    .uuid('Invalid room ID format'),
  type: messageTypeEnum,
  content: z
    .string()
    .min(1, 'Content is required')
    .max(5000, 'Content must be at most 5,000 characters'),
  metadata: z
    .object({
      imageUrl: z.string().url().optional(),
      thumbnailUrl: z.string().url().optional(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      videoUrl: z.string().url().optional(),
      videoDuration: z.number().positive().optional(),
      fileUrl: z.string().url().optional(),
      fileName: z.string().optional(),
      fileSize: z.number().int().positive().optional(),
      fileMimeType: z.string().optional(),
      emojiPackId: z.string().uuid().optional(),
      emojiId: z.string().uuid().optional(),
      emojiImageUrl: z.string().url().optional(),
    })
    .optional(),
});

export const messageQuerySchema = z.object({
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
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MessageQueryInput = z.infer<typeof messageQuerySchema>;
