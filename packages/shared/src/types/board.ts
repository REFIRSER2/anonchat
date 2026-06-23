export interface BoardPostPreview {
  id: string;
  title: string;
  authorName: string;
  commentCount: number;
  createdAt: string;
}

export interface Board {
  id: string;
  name: string;
  description: string;
  iconUrl: string | null;
  bannerUrl: string | null;
  createdBy: string;
  isApproved: boolean;
  isActive: boolean;
  postCount: number;
  memberCount: number;
  hotThreshold: number;
  announcement: string | null;
  approvalVotes?: number;
  approvalThreshold?: number;
  createdAt: string;
  updatedAt: string;
  posts?: BoardPostPreview[];
  categoryAssignment?: { categoryId: string } | null;
}

export type BoardMemberRole = 'owner' | 'admin' | 'member';

export interface BoardMember {
  id: string;
  boardId: string;
  userId: string;
  role: BoardMemberRole;
  joinedAt: string;
  user?: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
    uniqueTag: string;
  };
}

export interface BoardPost {
  id: string;
  boardId: string;
  authorId: string;
  authorName: string;
  title: string;
  content: string;
  hasPassword: boolean;
  hasImage?: boolean;
  isPinned: boolean;
  isHidden: boolean;
  isHot: boolean;
  voteCount: number;
  viewCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  author?: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
    uniqueTag?: string;
  };
}

export interface BoardComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
  deletedAt: string | null;
  author?: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
  };
}

export type BoardPostFilter = 'all' | 'hot' | 'pinned';

export interface BoardBan {
  id: string;
  boardId: string;
  userId: string;
  reason: string | null;
  bannedBy: string;
  createdAt: string;
  user?: {
    id: string;
    nickname: string;
    avatarUrl: string | null;
  };
}

export interface BoardAd {
  id: string;
  boardId: string;
  imageUrl: string;
  linkUrl: string;
  title: string | null;
  isActive: boolean;
  impressionCount: number;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardAdStats {
  ads: BoardAd[];
  totalImpressions: number;
  totalClicks: number;
}

export interface BoardCategory {
  id: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  boards?: Board[];
}
