export type MessageType = 'text' | 'image' | 'video' | 'file' | 'emoji' | 'system' | 'poll';

export interface MentionInfo {
  userId?: string;
  roleId?: string;
  isEveryone: boolean;
  displayName: string;
}

export interface ReplyInfo {
  id: string;
  senderNickname: string;
  content: string;
}

export interface AttachmentItem {
  type: 'image' | 'video' | 'file';
  url: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
}

export interface MessageMetadata {
  imageUrl?: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  videoUrl?: string;
  videoDuration?: number;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  fileMimeType?: string;
  emojiPackId?: string;
  emojiId?: string;
  emojiImageUrl?: string;
  /** Grouped attachments for multi-file messages */
  attachments?: AttachmentItem[];
}

/** Status of a message for optimistic update tracking */
export type MessageStatus = 'pending' | 'sent' | 'failed';

export interface Message {
  id: string;
  roomId: string;
  userId: string;
  senderNickname: string;
  senderAvatarUrl: string | null;
  senderAnonAvatarUrl: string | null;
  senderCountry: string | null;
  senderProfileType?: string;
  type: MessageType;
  content: string;
  metadata: MessageMetadata | null;
  replyToId: string | null;
  replyTo: ReplyInfo | null;
  mentions: MentionInfo[];
  readCount: number;
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  recalledAt: Date | null;
  hiddenAt: Date | null;
  hiddenBy: string | null;
  /** Optimistic update status - only set on client side */
  _status?: MessageStatus;
  /** Temporary ID used for optimistic messages before server confirmation */
  _tempId?: string;
}
