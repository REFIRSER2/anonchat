export interface AdminStats {
  totalUsers: number;
  totalRooms: number;
  totalMessages: number;
  pendingReports: number;
  activeToday: number;
}

export interface AdminUser {
  id: string;
  uniqueTag: string;
  phone: string;
  nickname: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  isSuspended: boolean;
  createdAt: Date;
  lastActiveAt: Date;
}

export interface AdminRoom {
  id: string;
  title: string;
  memberCount: number;
  isPublic: boolean;
  roomType: string;
  createdAt: Date;
}

export interface AppBanner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string | null;
  isActive: boolean;
  order: number;
  clickCount: number;
  createdAt: Date;
  expiresAt: Date | null;
}

export interface AdminEmojiPack {
  id: string;
  name: string;
  description: string;
  creatorId: string;
  thumbnailUrl: string;
  emojiCount: number;
  downloadCount: number;
  isApproved: boolean;
  createdAt: Date;
  creator?: { nickname: string; uniqueTag: string };
}

export interface UserBanRecord {
  id: string;
  userId: string;
  adminId: string;
  banType: 'mute' | 'room_ban' | 'full_ban';
  reason: string;
  isPermanent: boolean;
  expiresAt: Date | null;
  isActive: boolean;
  isRead: boolean;
  liftedBy: string | null;
  liftedAt: Date | null;
  createdAt: Date;
  admin?: { nickname: string };
}

export interface BanDuration {
  amount: number;
  unit: 'hours' | 'days' | 'months' | 'years';
}

export interface Report {
  id: string;
  reporterId: string;
  targetType: 'user' | 'room' | 'message' | 'emoji' | 'profile';
  targetId: string;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  reporter?: { nickname: string; uniqueTag: string };
}

export interface UserReportHistory {
  reportsMade: number;
  reportsReceived: number;
  recentReports: Report[];
}

export interface UserWarning {
  id: string;
  userId: string;
  adminId: string;
  reason: string;
  isRead: boolean;
  createdAt: Date;
  admin?: { nickname: string };
}

export interface UserWarningsResponse {
  warnings: UserWarning[];
  warningCount: number;
}

export interface AdminThread {
  id: string;
  title: string;
  creatorId: string;
  messageCount: number;
  lastActiveAt: string;
  createdAt: string;
  isArchived: boolean;
}

export interface AdminThreadMessage {
  id: string;
  senderNickname: string;
  senderUserId: string;
  type: string;
  content: string;
  createdAt: string;
}

export type AppNoticeType = 'announcement' | 'update' | 'event' | 'maintenance';

export interface AppNotice {
  id: string;
  title: string;
  content: string;
  type: AppNoticeType;
  isPinned: boolean;
  isActive: boolean;
  priority: number;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
  author?: { id: string; nickname: string };
}
