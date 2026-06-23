import { z } from 'zod';

export const updateUserProfileSchema = z.object({
  nickname: z
    .string()
    .min(2, 'Nickname must be at least 2 characters')
    .max(20, 'Nickname must be at most 20 characters')
    .trim()
    .optional(),
  avatarUrl: z
    .string()
    .url('Invalid avatar URL')
    .optional(),
  anonNickname: z
    .string()
    .min(2, 'Anonymous nickname must be at least 2 characters')
    .max(20, 'Anonymous nickname must be at most 20 characters')
    .trim()
    .optional(),
  anonAvatarUrl: z
    .string()
    .url('Invalid anonymous avatar URL')
    .nullable()
    .optional(),
  anonBio: z
    .string()
    .max(500)
    .optional(),
  anonBannerUrl: z
    .string()
    .url('Invalid anonymous banner URL')
    .nullable()
    .optional(),
  anonStatusText: z
    .string()
    .max(100)
    .optional(),
  country: z
    .string()
    .length(2, 'Country code must be exactly 2 characters')
    .toUpperCase()
    .optional(),
});

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;
