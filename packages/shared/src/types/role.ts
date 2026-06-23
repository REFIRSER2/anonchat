export interface Role {
  id: string;
  roomId: string;
  name: string;
  color: string;
  position: number;
  permissions: Record<string, boolean>;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { members: number };
}

export const PERMISSIONS = {
  SEND_MESSAGES: 'send_messages',
  MANAGE_MESSAGES: 'manage_messages',
  MANAGE_MEMBERS: 'manage_members',
  KICK_MEMBERS: 'kick_members',
  BAN_MEMBERS: 'ban_members',
  MANAGE_ROLES: 'manage_roles',
  MANAGE_ROOM: 'manage_room',
  MANAGE_EMOJIS: 'manage_emojis',
  UPLOAD_FILES: 'upload_files',
  MANAGE_ANNOUNCEMENTS: 'manage_announcements',
  PIN_MESSAGES: 'pin_messages',
  CREATE_POLLS: 'create_polls',
  MANAGE_THREADS: 'manage_threads',
  MENTION_EVERYONE: 'mention_everyone',
  SET_WELCOME_MESSAGE: 'set_welcome_message',
  SET_PASSWORD: 'set_password',
} as const;

export const PERMISSION_LABELS: Record<string, string> = {
  send_messages: '메시지 보내기',
  manage_messages: '메시지 관리',
  manage_members: '멤버 관리',
  kick_members: '멤버 추방',
  ban_members: '멤버 차단',
  manage_roles: '역할 관리',
  manage_room: '채팅방 관리',
  manage_emojis: '이모지 관리',
  upload_files: '파일 업로드',
  manage_announcements: '공지사항 관리',
  pin_messages: '메시지 고정',
  create_polls: '투표 만들기',
  manage_threads: '세션 관리',
  mention_everyone: '전체 멘션',
  set_welcome_message: '환영 메시지 설정',
  set_password: '비밀번호 설정',
};

export type PermissionKey = typeof PERMISSIONS[keyof typeof PERMISSIONS];
