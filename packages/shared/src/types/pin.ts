export interface PinnedMessage {
  id: string;
  roomId: string;
  messageId: string;
  pinnedBy: string;
  pinnedAt: Date;
  message: {
    id: string;
    senderNickname: string;
    content: string;
    type: string;
    createdAt: Date;
  };
}
