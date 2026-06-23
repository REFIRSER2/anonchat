import { z } from 'zod';

export const createEmojiPackSchema = z.object({
  name: z.string().min(1).max(30),
  description: z.string().max(200).optional(),
  thumbnailUrl: z.string().url(),
  hashtags: z.array(z.string().min(1).max(30)).max(10).optional(),
  category: z.enum(['reaction', 'standard']).default('standard'),
  emojis: z.array(z.object({
    name: z.string().min(1).max(30),
    imageUrl: z.string().url(),
    order: z.number().int().min(0).optional(),
  })).min(1).max(50),
});

export const emojiPackQuerySchema = z.object({
  search: z.string().optional(),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  category: z.enum(['reaction', 'standard']).optional(),
});

export type CreateEmojiPackInput = z.infer<typeof createEmojiPackSchema>;
