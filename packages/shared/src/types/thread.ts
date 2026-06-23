export interface Thread {
  id: string;
  roomId: string;
  parentMsgId: string;
  title: string;
  creatorId: string;
  isArchived: boolean;
  messageCount: number;
  lastActiveAt: Date;
  createdAt: Date;
  members?: { userId: string }[];
  lastMessage?: { content: string; senderNickname: string; createdAt: Date } | null;
  _count?: { messages: number; members: number };
}

export interface ThreadMessage {
  id: string;
  threadId: string;
  userId: string;
  senderNickname: string;
  type: string;
  content: string;
  metadata: Record<string, any> | null;
  replyToId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface MentionCandidate {
  members: { userId: string; nickname: string }[];
  roles: { id: string; name: string; color: string }[];
}

export interface ThreadMemberPermission {
  userId: string;
  nickname: string;
  canView: boolean;
  canJoin: boolean;
  canSend: boolean;
  joinedAt: Date;
}
