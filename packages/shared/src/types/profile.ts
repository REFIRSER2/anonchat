export type PrivacyLevel = 'public' | 'friends_only' | 'private';

export interface PrivacySettings {
  privacyProfile: PrivacyLevel;
  privacyActivity: PrivacyLevel;
  privacyComments: PrivacyLevel;
  privacyFriends: PrivacyLevel;
  privacyStats: PrivacyLevel;
}

export interface PrivacyVisibility {
  canViewProfile: boolean;
  canViewStats: boolean;
  canViewActivity: boolean;
  canViewComments: boolean;
  canViewFriends: boolean;
  settings?: PrivacySettings;
}

export interface Profile {
  id: string;
  uniqueTag: string;
  nickname: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string;
  level: number;
  statusText: string;
  country?: string;
  createdAt: Date;
  lastActiveAt?: Date | null;
  profileType?: string;
  roomCount: number;
  messageCount: number;
  privacy?: PrivacyVisibility;
}

export interface NicknameHistoryItem {
  id: string;
  oldName: string;
  newName: string;
  changedAt: Date;
}

export interface ProfileComment {
  id: string;
  authorId: string;
  authorNickname: string | null;
  authorProfileType: string | null;
  author: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
  };
  content: string;
  createdAt: Date;
}

export interface ProfileLikeInfo {
  count: number;
  liked: boolean;
}

export interface ShowcaseItem {
  id: string;
  userId: string;
  type: 'photo' | 'post' | 'achievement';
  title: string | null;
  description: string | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  sortOrder: number;
  createdAt: Date;
}
