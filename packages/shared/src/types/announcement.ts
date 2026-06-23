export interface Announcement {
  id: string;
  roomId: string;
  authorId: string;
  content: string;
  isPinned: boolean;
  createdAt: Date;
}
