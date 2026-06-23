import { z } from 'zod';

export const sendCodeSchema = z.object({
  phone: z
    .string()
    .min(10, '전화번호는 최소 10자 이상이어야 합니다')
    .max(20, '전화번호는 최대 20자까지 가능합니다')
    .trim(),
  type: z.enum(['register', 'login']),
});

export const verifyCodeSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(20)
    .trim(),
  code: z
    .string()
    .length(6, '인증번호는 6자리입니다'),
  type: z.enum(['register', 'login']),
});

export const registerSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(20)
    .trim(),
  password: z
    .string()
    .min(8, '비밀번호는 최소 8자 이상이어야 합니다')
    .max(100)
    .regex(/[a-z]/, '비밀번호에 영문 소문자가 포함되어야 합니다')
    .regex(/[A-Z]/, '비밀번호에 영문 대문자가 포함되어야 합니다')
    .regex(/[0-9]/, '비밀번호에 숫자가 포함되어야 합니다'),
  nickname: z
    .string()
    .min(2, '닉네임은 최소 2자 이상이어야 합니다')
    .max(20, '닉네임은 최대 20자까지 가능합니다')
    .trim(),
  gpsCountry: z
    .string()
    .length(2, 'GPS 국가 코드는 2자리여야 합니다')
    .optional(),
});

export const loginSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(20)
    .trim(),
  password: z
    .string()
    .min(1),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const deleteAccountByPhoneSchema = z.object({
  phone: z
    .string()
    .min(10)
    .max(20)
    .trim(),
});

export type SendCodeInput = z.infer<typeof sendCodeSchema>;
export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type DeleteAccountByPhoneInput = z.infer<typeof deleteAccountByPhoneSchema>;
