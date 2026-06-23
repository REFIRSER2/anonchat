import type { MemberRole } from './user';

export type RoomType = 'open' | 'private' | 'dm' | 'group';

export interface LastMessage {
  content: string;
  type: string;
  senderNickname: string;
  createdAt: string;
}

export interface Room {
  id: string;
  title: string;
  description: string;
  coverImageUrl: string | null;
  logoImageUrl: string | null;
  hashtags: string[];
  maxMembers: number;
  memberCount: number;
  isPublic: boolean;
  roomType: RoomType;
  welcomeMessage: string | null;
  threadAutoDeleteDays: number | null;
  slowModeSeconds: number | null;
  memberApproval: boolean;
  chatTheme: string | null;
  chatBgColor: string | null;
  chatMsgBoxColor: string | null;
  chatTextColor: string | null;
  chatNicknameColor: string | null;
  chatTimestampColor: string | null;
  chatDateDividerColor: string | null;
  chatSystemMsgColor: string | null;
  hasPassword: boolean;
  likeCount: number;
  xp: number;
  level: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  lastMessage?: LastMessage | null;
  owner?: RoomOwner | null;
  dmPartnerAvatarUrl?: string | null;
  dmPartnerNickname?: string | null;
}

export interface RoomOwner {
  id: string;
  nickname: string;
  avatarUrl: string | null;
}

export interface RoomInvitation {
  id: string;
  roomId: string;
  inviterId: string;
  inviteeId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: Date;
  expiresAt: Date;
  room?: Pick<Room, 'id' | 'title' | 'description' | 'logoImageUrl' | 'memberCount' | 'roomType'>;
}

export type ProfileType = 'anonymous' | 'main';

export interface RoomMember {
  id: string;
  userId: string;
  roomId: string;
  role: MemberRole;
  nickname: string;
  profileType: ProfileType;
  joinedAt: Date;
  isMuted: boolean;
  mutedUntil: Date | null;
  isBanned: boolean;
}
