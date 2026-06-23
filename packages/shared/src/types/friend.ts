export type FriendProfileType = 'main' | 'anonymous';

export interface Friendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  profileType: FriendProfileType;
  status: 'pending' | 'accepted' | 'blocked';
  createdAt: Date;
  updatedAt: Date;
  requester?: FriendUser;
  addressee?: FriendUser;
}

export interface FriendUser {
  id: string;
  uniqueTag: string;
  nickname: string;
  avatarUrl: string | null;
  statusText: string;
  country?: string | null;
  lastActiveAt: Date;
  // Anonymous profile fields (populated when profileType is 'anonymous')
  anonNickname?: string | null;
  anonAvatarUrl?: string | null;
  anonStatusText?: string | null;
}

export interface FriendGroup {
  id: string;
  name: string;
  order: number;
  memberCount?: number;
  members?: FriendGroupMember[];
}

export interface FriendGroupMember {
  id: string;
  friendId: string;
  friend?: FriendUser;
}
