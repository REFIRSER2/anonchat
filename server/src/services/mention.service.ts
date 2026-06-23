import prisma from '../lib/prisma';

export interface ParsedMention {
  id: string;
  messageId: string;
  userId: string | null;
  roleId: string | null;
  isEveryone: boolean;
}

export async function processMentions(
  messageId: string,
  roomId: string,
  content: string
): Promise<ParsedMention[]> {
  const mentionRegex = /@(\S+)/g;
  const matches: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = mentionRegex.exec(content)) !== null) {
    matches.push(match[1]);
  }

  if (matches.length === 0) {
    return [];
  }

  // Deduplicate mentions
  const uniqueMentions = [...new Set(matches)];

  // Fetch room members and roles for resolution
  const [roomMembers, roomRoles] = await Promise.all([
    prisma.roomMember.findMany({
      where: { roomId },
      select: { userId: true, nickname: true },
    }),
    prisma.role.findMany({
      where: { roomId },
      select: { id: true, name: true },
    }),
  ]);

  const mentionData: Array<{
    messageId: string;
    userId: string | null;
    roleId: string | null;
    isEveryone: boolean;
  }> = [];

  for (const mentionText of uniqueMentions) {
    const lowerText = mentionText.toLowerCase();

    // Check @everyone
    if (lowerText === 'everyone') {
      mentionData.push({
        messageId,
        userId: null,
        roleId: null,
        isEveryone: true,
      });
      continue;
    }

    // Check role by name (case insensitive)
    const matchedRole = roomRoles.find(
      (r) => r.name.toLowerCase() === lowerText
    );
    if (matchedRole) {
      mentionData.push({
        messageId,
        userId: null,
        roleId: matchedRole.id,
        isEveryone: false,
      });
      continue;
    }

    // Check member by nickname (case insensitive)
    const matchedMember = roomMembers.find(
      (m) => m.nickname.toLowerCase() === lowerText
    );
    if (matchedMember) {
      mentionData.push({
        messageId,
        userId: matchedMember.userId,
        roleId: null,
        isEveryone: false,
      });
      continue;
    }

    // Unresolved mention — skip silently
  }

  if (mentionData.length === 0) {
    return [];
  }

  // Create all mentions in batch
  await prisma.mention.createMany({
    data: mentionData,
  });

  // Fetch the created mentions to return with IDs
  const createdMentions = await prisma.mention.findMany({
    where: { messageId },
    select: {
      id: true,
      messageId: true,
      userId: true,
      roleId: true,
      isEveryone: true,
    },
  });

  return createdMentions;
}

export async function getMentionCandidates(roomId: string) {
  const [members, roles] = await Promise.all([
    prisma.roomMember.findMany({
      where: { roomId, isBanned: false },
      select: { userId: true, nickname: true },
    }),
    prisma.role.findMany({
      where: { roomId },
      select: { id: true, name: true, color: true },
    }),
  ]);

  return { members, roles };
}
