export interface PollOption {
  id: string;
  text: string;
  order: number;
  _count: { votes: number };
  votes?: { userId: string }[];
}

export interface Poll {
  id: string;
  roomId: string;
  messageId: string;
  question: string;
  isMultiple: boolean;
  isAnonymous: boolean;
  endsAt: Date | null;
  createdAt: Date;
  options: PollOption[];
}

export interface CreatePollParams {
  question: string;
  options: string[];
  isMultiple?: boolean;
  isAnonymous?: boolean;
  endsAt?: string;
}
