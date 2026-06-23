export type MemberRole = 'owner' | 'admin' | 'member';

export interface User {
  id: string;
  uniqueTag: string;
  phone: string;
  email: string | null;
  nickname: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string;
  level: number;
  statusText: string;
  anonNickname: string;
  anonAvatarUrl: string | null;
  anonBannerUrl: string | null;
  anonBio: string;
  anonStatusText: string;
  country?: string;
  isPhoneVerified: boolean;
  isAdmin: boolean;
  createdAt: Date;
  lastActiveAt: Date;
}
