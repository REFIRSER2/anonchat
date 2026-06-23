/**
 * Mobile theme constants - unified with desktop via @anon-chat/shared.
 * All screens should import from here instead of hardcoding colors/spacing.
 */
import { darkColors, spacing, radius, typography } from '@anon-chat/shared';

export const colors = darkColors;
export { spacing, radius, typography };

/** Mobile-specific size constants */
export const sizes = {
  // Tab bar
  tabBarHeight: 56,
  tabBarPaddingBottom: 6,

  // Avatars
  avatarSm: 32,
  avatarMd: 44,
  avatarLg: 80,

  // Icons
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,

  // Touch targets (minimum 44px for accessibility)
  touchTarget: 44,

  // Input
  inputHeight: 44,

  // Buttons
  buttonHeight: 48,
  buttonSm: 36,
} as const;

/** Common hit slop for small touch targets */
export const hitSlop = { top: 8, bottom: 8, left: 8, right: 8 };
