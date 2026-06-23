import { z } from 'zod';

export const createBlockSchema = z.object({
  blockedId: z
    .string()
    .uuid('Invalid blockedId format'),
  roomId: z
    .string()
    .uuid('Invalid roomId format'),
});

export type CreateBlockInput = z.infer<typeof createBlockSchema>;
