export interface UserBlock {
  id: string;
  blockerId: string;
  blockedId: string;
  roomId: string;
  createdAt: Date;
}
