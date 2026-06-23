export interface TypographyStyle {
  fontSize: number;
  fontWeight: '400' | '600' | '700';
  lineHeight: number;
}

export const typography = {
  heading1: { fontSize: 24, fontWeight: '700' as const, lineHeight: 32 },
  heading2: { fontSize: 20, fontWeight: '600' as const, lineHeight: 28 },
  heading3: { fontSize: 16, fontWeight: '600' as const, lineHeight: 24 },
  body: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
  small: { fontSize: 10, fontWeight: '400' as const, lineHeight: 14 },
} as const satisfies Record<string, TypographyStyle>;

export type TypographyVariant = keyof typeof typography;
