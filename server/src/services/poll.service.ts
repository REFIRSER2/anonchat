import prisma from '../lib/prisma';
import { AppError } from '../middleware/error.middleware';

interface CreatePollData {
  roomId: string;
  userId: string;
  question: string;
  options: string[];
  isMultiple?: boolean;
  isAnonymous?: boolean;
  endsAt?: string;
}

export async function createPoll(data: CreatePollData) {
  // Verify membership
  const member = await prisma.roomMember.findUnique({
    where: { userId_roomId: { userId: data.userId, roomId: data.roomId } },
  });
  if (!member) throw new AppError(403, 'PERMISSION_DENIED', 'Not a member');
  if (member.isBanned) throw new AppError(403, 'USER_BANNED', 'Banned from room');

  // Create message + poll in transaction
  const result = await prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        roomId: data.roomId,
        userId: data.userId,
        senderNickname: member.nickname,
        type: 'poll',
        content: data.question,
      },
    });

    const poll = await tx.poll.create({
      data: {
        roomId: data.roomId,
        messageId: message.id,
        question: data.question,
        isMultiple: data.isMultiple || false,
        isAnonymous: data.isAnonymous || false,
        endsAt: data.endsAt ? new Date(data.endsAt) : undefined,
        options: {
          create: data.options.map((text, i) => ({ text, order: i })),
        },
      },
      include: {
        options: { orderBy: { order: 'asc' }, include: { _count: { select: { votes: true } } } },
      },
    });

    return { message, poll };
  });

  return result;
}

export async function getPollByMessageId(messageId: string) {
  const poll = await prisma.poll.findUnique({
    where: { messageId },
    include: {
      options: {
        orderBy: { order: 'asc' },
        include: {
          _count: { select: { votes: true } },
          votes: { select: { userId: true } },
        },
      },
    },
  });
  if (!poll) throw new AppError(404, 'NOT_FOUND', 'Poll not found');
  return poll;
}

export async function getPoll(pollId: string) {
  const poll = await prisma.poll.findUnique({
    where: { id: pollId },
    include: {
      options: {
        orderBy: { order: 'asc' },
        include: {
          _count: { select: { votes: true } },
          votes: { select: { userId: true } },
        },
      },
    },
  });
  if (!poll) throw new AppError(404, 'NOT_FOUND', 'Poll not found');
  return poll;
}

export async function votePoll(pollId: string, userId: string, optionIds: string[]) {
  const poll = await prisma.poll.findUnique({
    where: { id: pollId },
    include: { options: true },
  });
  if (!poll) throw new AppError(404, 'NOT_FOUND', 'Poll not found');

  if (poll.endsAt && new Date() > poll.endsAt) {
    throw new AppError(400, 'POLL_ENDED', 'This poll has ended');
  }

  // Validate option IDs
  const validOptionIds = poll.options.map(o => o.id);
  for (const optionId of optionIds) {
    if (!validOptionIds.includes(optionId)) throw new AppError(400, 'INVALID_OPTION', 'Invalid option');
  }

  if (!poll.isMultiple && optionIds.length > 1) {
    throw new AppError(400, 'SINGLE_CHOICE', 'This poll allows only one choice');
  }

  // Remove existing votes then add new ones
  await prisma.$transaction(async (tx) => {
    await tx.pollVote.deleteMany({
      where: { userId, option: { pollId } },
    });
    await tx.pollVote.createMany({
      data: optionIds.map(optionId => ({ optionId, userId })),
    });
  });

  return getPoll(pollId);
}
