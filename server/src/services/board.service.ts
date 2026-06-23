import prisma from '../lib/prisma';
import { hash, compare } from 'bcrypt';
import { AppError } from '../middleware/error.middleware';
import redis from '../lib/redis';

// ─── HTML Sanitization ──────────────────────────────────

const ALLOWED_TAGS = new Set([
  'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'em', 'u', 's', 'b', 'i',
  'blockquote', 'pre', 'code',
  'ul', 'ol', 'li',
  'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'div', 'span',
]);

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href']),
  img: new Set(['src', 'alt']),
};

export function sanitizeHtml(html: string): string {
  // Remove script, iframe, object, embed, form, input tags and their contents
  let result = html.replace(/<(script|iframe|object|embed|form|input)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  // Remove self-closing versions too
  result = result.replace(/<(script|iframe|object|embed|form|input)\b[^>]*\/?>/gi, '');

  // Remove event handler attributes (onclick, onerror, onload, etc.)
  result = result.replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Remove javascript: URLs in any attribute
  result = result.replace(/\s+href\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*')/gi, '');
  result = result.replace(/\s+src\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*')/gi, '');

  // Process tags: remove disallowed tags (keep their contents), strip disallowed attributes from allowed tags
  result = result.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (match, tagName: string, attrs: string) => {
    const tag = tagName.toLowerCase();
    const isClosing = match.startsWith('</');

    if (!ALLOWED_TAGS.has(tag)) {
      return '';
    }

    if (isClosing) {
      return `</${tag}>`;
    }

    // Filter attributes for allowed tags
    const allowedAttrsForTag = ALLOWED_ATTRS[tag];
    if (!allowedAttrsForTag) {
      // Tag is allowed but no attributes are permitted
      const selfClose = match.trimEnd().endsWith('/>') ? ' /' : '';
      return `<${tag}${selfClose}>`;
    }

    // Parse and filter attributes
    const filteredAttrs: string[] = [];
    const attrRegex = /\s+([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(attrs)) !== null) {
      const attrName = attrMatch[1].toLowerCase();
      const attrValue = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';

      if (allowedAttrsForTag.has(attrName)) {
        // Skip javascript: URLs
        if ((attrName === 'href' || attrName === 'src') && /^\s*javascript:/i.test(attrValue)) {
          continue;
        }
        filteredAttrs.push(` ${attrName}="${attrValue}"`);
      }
    }

    const selfClose = match.trimEnd().endsWith('/>') ? ' /' : '';
    return `<${tag}${filteredAttrs.join('')}${selfClose}>`;
  });

  return result;
}

// ─── Helpers ──────────────────────────────────

export async function isAppAdmin(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
  return !!user?.isAdmin;
}

// ─── Board Categories ──────────────────────────────────

export async function getBoardCategories() {
  return prisma.boardCategory.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true,
      name: true,
      displayOrder: true,
      isActive: true,
      createdAt: true,
    },
  });
}

export async function createBoardCategory(name: string, displayOrder: number = 0) {
  const existing = await prisma.boardCategory.findUnique({ where: { name } });
  if (existing) {
    throw new AppError(409, 'CATEGORY_EXISTS', 'A category with this name already exists');
  }

  return prisma.boardCategory.create({
    data: { name, displayOrder },
  });
}

export async function updateBoardCategory(
  categoryId: string,
  data: { name?: string; displayOrder?: number; isActive?: boolean },
) {
  const category = await prisma.boardCategory.findUnique({ where: { id: categoryId } });
  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  }

  if (data.name && data.name !== category.name) {
    const existing = await prisma.boardCategory.findUnique({ where: { name: data.name } });
    if (existing) {
      throw new AppError(409, 'CATEGORY_EXISTS', 'A category with this name already exists');
    }
  }

  return prisma.boardCategory.update({
    where: { id: categoryId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.displayOrder !== undefined && { displayOrder: data.displayOrder }),
      ...(data.isActive !== undefined && { isActive: data.isActive }),
    },
  });
}

export async function deleteBoardCategory(categoryId: string) {
  const category = await prisma.boardCategory.findUnique({ where: { id: categoryId } });
  if (!category) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  }

  // Cascade deletes assignments automatically
  return prisma.boardCategory.delete({ where: { id: categoryId } });
}

export async function assignBoardToCategory(boardId: string, categoryId: string) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
  if (!board) throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');

  const category = await prisma.boardCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');

  // Upsert: if board already has a category, update it
  const existing = await prisma.boardCategoryAssignment.findUnique({ where: { boardId } });
  if (existing) {
    return prisma.boardCategoryAssignment.update({
      where: { id: existing.id },
      data: { categoryId },
    });
  }

  return prisma.boardCategoryAssignment.create({
    data: { categoryId, boardId },
  });
}

export async function removeBoardFromCategory(boardId: string) {
  const existing = await prisma.boardCategoryAssignment.findUnique({ where: { boardId } });
  if (!existing) throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Board is not assigned to any category');

  return prisma.boardCategoryAssignment.delete({ where: { id: existing.id } });
}

export async function getBoardsGroupedByCategory() {
  // Get all active categories with their boards
  const categories = await prisma.boardCategory.findMany({
    where: { isActive: true },
    orderBy: { displayOrder: 'asc' },
    select: {
      id: true,
      name: true,
      displayOrder: true,
      isActive: true,
      createdAt: true,
      boards: {
        select: {
          board: {
            select: {
              id: true,
              name: true,
              description: true,
              iconUrl: true,
              bannerUrl: true,
              postCount: true,
              memberCount: true,
              hotThreshold: true,
              announcement: true,
              createdBy: true,
              createdAt: true,
              updatedAt: true,
              isApproved: true,
              isActive: true,
              approvalVotes: true,
              approvalThreshold: true,
              posts: {
                where: { deletedAt: null, isHidden: false },
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: {
                  id: true,
                  title: true,
                  authorName: true,
                  commentCount: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      },
    },
  });

  // Transform and filter - include both approved and unapproved (temporary) boards
  return categories.map((cat) => ({
    ...cat,
    boards: cat.boards
      .map((a) => a.board)
      .filter((b) => b.isActive),
  }));
}

// ─── Board CRUD ──────────────────────────────────

export async function getBoards(page: number, limit: number, search?: string) {
  // Show both approved and unapproved (temporary) boards
  const where: any = {
    isActive: true,
  };

  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, boards] = await Promise.all([
    prisma.board.count({ where }),
    prisma.board.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { postCount: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        name: true,
        description: true,
        iconUrl: true,
        bannerUrl: true,
        isApproved: true,
        postCount: true,
        memberCount: true,
        hotThreshold: true,
        announcement: true,
        approvalVotes: true,
        approvalThreshold: true,
        createdBy: true,
        createdAt: true,
        updatedAt: true,
        categoryAssignment: {
          select: {
            categoryId: true,
          },
        },
        posts: {
          where: { deletedAt: null, isHidden: false },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            title: true,
            authorName: true,
            commentCount: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  return {
    boards,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function searchBoardPosts(query: string, page: number, limit: number) {
  const where: any = {
    deletedAt: null,
    board: { isApproved: true, isActive: true },
    OR: [
      { title: { contains: query, mode: 'insensitive' } },
      { content: { contains: query, mode: 'insensitive' } },
    ],
  };

  const [total, posts] = await Promise.all([
    prisma.boardPost.count({ where }),
    prisma.boardPost.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        boardId: true,
        authorName: true,
        title: true,
        isPinned: true,
        isHot: true,
        voteCount: true,
        viewCount: true,
        commentCount: true,
        createdAt: true,
        board: { select: { id: true, name: true, iconUrl: true } },
      },
    }),
  ]);

  return {
    posts: posts.map((p) => ({
      ...p,
      boardName: p.board.name,
      boardIconUrl: p.board.iconUrl,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getBoard(boardId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: {
      id: true,
      name: true,
      description: true,
      iconUrl: true,
      bannerUrl: true,
      createdBy: true,
      isApproved: true,
      isActive: true,
      postCount: true,
      memberCount: true,
      hotThreshold: true,
      announcement: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  return board;
}

export async function requestBoard(
  userId: string,
  name: string,
  description: string,
  iconUrl?: string | null,
  categoryId?: string | null,
) {
  // Check for duplicate board name
  const existing = await prisma.board.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, isActive: true },
  });
  if (existing) {
    throw new AppError(409, 'BOARD_NAME_EXISTS', 'A board with this name already exists');
  }

  // Validate category if provided
  if (categoryId) {
    const cat = await prisma.boardCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!cat) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Board category not found');
  }

  const board = await prisma.$transaction(async (tx) => {
    const newBoard = await tx.board.create({
      data: {
        name,
        description,
        iconUrl: iconUrl || undefined,
        createdBy: userId,
        isApproved: false,
        memberCount: 1,
        approvalThreshold: 10,
      },
    });

    // Add creator as owner member
    await tx.boardMember.create({
      data: {
        boardId: newBoard.id,
        userId,
        role: 'owner',
      },
    });

    // Assign to category if specified
    if (categoryId) {
      await tx.boardCategoryAssignment.create({
        data: {
          boardId: newBoard.id,
          categoryId,
        },
      });
    }

    return newBoard;
  });

  return board;
}

// ─── Approval Vote ──────────────────────────────────

export async function voteForBoardApproval(boardId: string, userId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true, isApproved: true, approvalVotes: true, approvalThreshold: true },
  });

  if (!board) throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  if (board.isApproved) throw new AppError(400, 'ALREADY_APPROVED', 'Board is already approved');

  // Check if already voted
  const existingVote = await prisma.boardApprovalVote.findUnique({
    where: { boardId_userId: { boardId, userId } },
  });
  if (existingVote) throw new AppError(409, 'ALREADY_VOTED', 'You have already voted for this board');

  // Create vote and increment count
  const result = await prisma.$transaction(async (tx) => {
    await tx.boardApprovalVote.create({
      data: { boardId, userId },
    });

    const updated = await tx.board.update({
      where: { id: boardId },
      data: { approvalVotes: { increment: 1 } },
    });

    // Auto-approve if threshold reached
    if (updated.approvalVotes >= updated.approvalThreshold) {
      return tx.board.update({
        where: { id: boardId },
        data: { isApproved: true },
      });
    }

    return updated;
  });

  return result;
}

export async function getBoardApprovalStatus(boardId: string, userId?: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { approvalVotes: true, approvalThreshold: true, isApproved: true },
  });
  if (!board) throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');

  let hasVoted = false;
  if (userId) {
    const vote = await prisma.boardApprovalVote.findUnique({
      where: { boardId_userId: { boardId, userId } },
    });
    hasVoted = !!vote;
  }

  return {
    approvalVotes: board.approvalVotes,
    approvalThreshold: board.approvalThreshold,
    isApproved: board.isApproved,
    hasVoted,
  };
}

export async function updateBoard(
  boardId: string,
  data: {
    name?: string;
    description?: string;
    iconUrl?: string | null;
    bannerUrl?: string | null;
    announcement?: string | null;
    hotThreshold?: number;
  },
) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  // Check for duplicate name if name is being changed
  if (data.name) {
    const existing = await prisma.board.findFirst({
      where: {
        name: { equals: data.name, mode: 'insensitive' },
        isActive: true,
        id: { not: boardId },
      },
    });
    if (existing) {
      throw new AppError(409, 'BOARD_NAME_EXISTS', 'A board with this name already exists');
    }
  }

  return prisma.board.update({
    where: { id: boardId },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.iconUrl !== undefined && { iconUrl: data.iconUrl }),
      ...(data.bannerUrl !== undefined && { bannerUrl: data.bannerUrl }),
      ...(data.announcement !== undefined && { announcement: data.announcement }),
      ...(data.hotThreshold !== undefined && { hotThreshold: data.hotThreshold }),
    },
  });
}

export async function deleteBoard(boardId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  // Soft delete
  return prisma.board.update({
    where: { id: boardId },
    data: { isActive: false },
  });
}

export async function getBoardMember(boardId: string, userId: string) {
  return prisma.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId } },
  });
}

// ─── Board Management ──────────────────────────────────

export async function updateBoardMemberRole(
  boardId: string,
  targetUserId: string,
  role: string,
) {
  const member = await prisma.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId: targetUserId } },
  });

  if (!member) {
    throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in this board');
  }

  if (member.role === 'owner') {
    throw new AppError(403, 'CANNOT_CHANGE_OWNER', 'Cannot change the owner role');
  }

  return prisma.boardMember.update({
    where: { id: member.id },
    data: { role },
  });
}

export async function getBoardMembers(boardId: string, page: number, limit: number) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  const [total, members] = await Promise.all([
    prisma.boardMember.count({ where: { boardId } }),
    prisma.boardMember.findMany({
      where: { boardId },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        boardId: true,
        userId: true,
        role: true,
        joinedAt: true,
        user: {
          select: {
            id: true,
            nickname: true,
            avatarUrl: true,
          },
        },
      },
    }),
  ]);

  return {
    members,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// ─── Admin Board Approval ──────────────────────────────────

export async function getPendingBoards(page: number, limit: number) {
  const where = { isApproved: false, isActive: true };

  const [total, boards] = await Promise.all([
    prisma.board.count({ where }),
    prisma.board.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        name: true,
        description: true,
        iconUrl: true,
        createdBy: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    boards,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function approveBoard(boardId: string, _adminId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true, isApproved: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  if (board.isApproved) {
    throw new AppError(400, 'ALREADY_APPROVED', 'Board is already approved');
  }

  return prisma.board.update({
    where: { id: boardId },
    data: { isApproved: true },
  });
}

export async function rejectBoard(boardId: string, _adminId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  // Hard delete the rejected board
  await prisma.board.delete({
    where: { id: boardId },
  });
}

// ─── Posts CRUD ──────────────────────────────────

export async function getPosts(
  boardId: string,
  page: number,
  limit: number,
  filter: 'all' | 'hot' | 'pinned' = 'all',
) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true, isApproved: true, isActive: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  const where: any = {
    boardId,
    deletedAt: null,
    isHidden: false,
  };

  if (filter === 'hot') {
    where.isHot = true;
  } else if (filter === 'pinned') {
    where.isPinned = true;
  }

  const [total, posts] = await Promise.all([
    prisma.boardPost.count({ where }),
    prisma.boardPost.findMany({
      where,
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        boardId: true,
        authorId: true,
        authorName: true,
        title: true,
        content: true,
        isPinned: true,
        isHot: true,
        voteCount: true,
        viewCount: true,
        commentCount: true,
        createdAt: true,
        updatedAt: true,
        passwordHash: true,
      },
    }),
  ]);

  // Batch fetch author avatars
  const authorIds = [...new Set(posts.map((p) => p.authorId))];
  const authors = authorIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: authorIds } },
        select: { id: true, nickname: true, avatarUrl: true },
      })
    : [];
  const authorMap = new Map(authors.map((a) => [a.id, a]));

  // Map to exclude passwordHash/content but include hasPassword & hasImage & author
  const data = posts.map(({ passwordHash, content, ...post }) => ({
    ...post,
    hasPassword: !!passwordHash,
    hasImage: /<img\s/i.test(content),
    author: authorMap.get(post.authorId) || undefined,
  }));

  return {
    posts: data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getPost(postId: string, viewerIp?: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: {
      id: true,
      boardId: true,
      authorId: true,
      authorName: true,
      title: true,
      content: true,
      isPinned: true,
      isHidden: true,
      isHot: true,
      voteCount: true,
      viewCount: true,
      commentCount: true,
      createdAt: true,
      updatedAt: true,
      deletedAt: true,
      passwordHash: true,
    },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  // Fetch author info (for admin display)
  const authorUser = await prisma.user.findUnique({
    where: { id: post.authorId },
    select: { id: true, nickname: true, avatarUrl: true, uniqueTag: true },
  });

  // Deduplicated view count: one increment per IP per post (7-day TTL)
  let viewCount = post.viewCount;
  if (viewerIp) {
    const redisKey = `board:post:viewers:${postId}`;
    try {
      const added = await redis.sadd(redisKey, viewerIp);
      if (added === 1) {
        // First view from this IP — increment
        await redis.expire(redisKey, 7 * 24 * 60 * 60); // 7 days
        prisma.boardPost.update({
          where: { id: postId },
          data: { viewCount: { increment: 1 } },
        }).catch(() => {});
        viewCount = post.viewCount + 1;
      }
    } catch {
      // Redis failure — fallback to old behavior (always increment)
      prisma.boardPost.update({
        where: { id: postId },
        data: { viewCount: { increment: 1 } },
      }).catch(() => {});
      viewCount = post.viewCount + 1;
    }
  }

  const { passwordHash, ...postData } = post;
  return {
    ...postData,
    hasPassword: !!passwordHash,
    viewCount,
    author: authorUser || undefined,
  };
}

export async function createPost(
  boardId: string,
  userId: string,
  title: string,
  content: string,
  password?: string,
) {
  // Check if user is banned from this board
  const banned = await prisma.boardBan.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (banned) throw new AppError(403, 'USER_BANNED', 'You are banned from this board');

  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true, isApproved: true, isActive: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  if (!board.isApproved || !board.isActive) {
    throw new AppError(400, 'BOARD_NOT_AVAILABLE', 'This board is not available for posting');
  }

  // Get user nickname for authorName
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { nickname: true },
  });
  const authorName = user?.nickname || 'Anonymous';

  const passwordHash = password ? await hash(password, 10) : undefined;
  const sanitizedContent = sanitizeHtml(content);

  const post = await prisma.$transaction(async (tx) => {
    const newPost = await tx.boardPost.create({
      data: {
        boardId,
        authorId: userId,
        authorName,
        title,
        content: sanitizedContent,
        ...(passwordHash && { passwordHash }),
      },
    });

    await tx.board.update({
      where: { id: boardId },
      data: { postCount: { increment: 1 } },
    });

    return newPost;
  });

  const { passwordHash: _ph, ...postData } = post;
  return {
    ...postData,
    hasPassword: !!_ph,
  };
}

export async function updatePost(
  postId: string,
  data: { title?: string; content?: string },
) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  const updateData: any = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.content !== undefined) updateData.content = sanitizeHtml(data.content);

  return prisma.boardPost.update({
    where: { id: postId },
    data: updateData,
    select: {
      id: true,
      boardId: true,
      authorId: true,
      authorName: true,
      title: true,
      content: true,
      isPinned: true,
      isHot: true,
      voteCount: true,
      viewCount: true,
      commentCount: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function deletePost(postId: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, boardId: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  await prisma.$transaction(async (tx) => {
    await tx.boardPost.update({
      where: { id: postId },
      data: { deletedAt: new Date() },
    });

    await tx.board.update({
      where: { id: post.boardId },
      data: { postCount: { decrement: 1 } },
    });
  });
}

export async function verifyPostPassword(postId: string, password: string): Promise<boolean> {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { passwordHash: true },
  });

  if (!post) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  if (!post.passwordHash) {
    // No password set, always valid
    return true;
  }

  return compare(password, post.passwordHash);
}

// ─── Post Management ──────────────────────────────────

export async function togglePostPin(postId: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, isPinned: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  return prisma.boardPost.update({
    where: { id: postId },
    data: { isPinned: !post.isPinned },
  });
}

export async function togglePostHidden(postId: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, isHidden: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  return prisma.boardPost.update({
    where: { id: postId },
    data: { isHidden: !post.isHidden },
  });
}

export async function adminDeletePost(postId: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, boardId: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  await prisma.$transaction(async (tx) => {
    await tx.boardPost.update({
      where: { id: postId },
      data: { deletedAt: new Date() },
    });

    await tx.board.update({
      where: { id: post.boardId },
      data: { postCount: { decrement: 1 } },
    });
  });
}

// ─── Voting ──────────────────────────────────

export async function votePost(postId: string, userId: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, boardId: true, voteCount: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  const existingVote = await prisma.boardVote.findUnique({
    where: { postId_userId: { postId, userId } },
  });

  if (existingVote) {
    // Remove vote
    await prisma.$transaction(async (tx) => {
      await tx.boardVote.delete({
        where: { id: existingVote.id },
      });

      await tx.boardPost.update({
        where: { id: postId },
        data: { voteCount: { decrement: 1 } },
      });
    });

    return { voted: false, voteCount: post.voteCount - 1 };
  } else {
    // Add vote
    const result = await prisma.$transaction(async (tx) => {
      await tx.boardVote.create({
        data: { postId, userId, value: 1 },
      });

      const updatedPost = await tx.boardPost.update({
        where: { id: postId },
        data: { voteCount: { increment: 1 } },
        select: { voteCount: true },
      });

      // Check hot threshold
      const board = await tx.board.findUnique({
        where: { id: post.boardId },
        select: { hotThreshold: true },
      });

      if (board && updatedPost.voteCount >= board.hotThreshold) {
        await tx.boardPost.update({
          where: { id: postId },
          data: { isHot: true },
        });
      }

      return updatedPost;
    });

    return { voted: true, voteCount: result.voteCount };
  }
}

export async function hasVoted(postId: string, userId: string): Promise<boolean> {
  const vote = await prisma.boardVote.findUnique({
    where: { postId_userId: { postId, userId } },
  });
  return !!vote;
}

// ─── Comments ──────────────────────────────────

export async function getComments(postId: string, page: number, limit: number) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  const where = { postId, deletedAt: null };

  const [total, comments] = await Promise.all([
    prisma.boardComment.count({ where }),
    prisma.boardComment.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        postId: true,
        authorId: true,
        authorName: true,
        content: true,
        createdAt: true,
      },
    }),
  ]);

  return {
    comments,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function addComment(postId: string, userId: string, content: string) {
  const post = await prisma.boardPost.findUnique({
    where: { id: postId },
    select: { id: true, boardId: true, deletedAt: true },
  });

  if (!post || post.deletedAt) {
    throw new AppError(404, 'POST_NOT_FOUND', 'Post not found');
  }

  // Check if user is banned from this board
  const banned = await prisma.boardBan.findUnique({ where: { boardId_userId: { boardId: post.boardId, userId } } });
  if (banned) throw new AppError(403, 'USER_BANNED', 'You are banned from this board');

  // Get user nickname for authorName
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { nickname: true },
  });
  const authorName = user?.nickname || 'Anonymous';

  const comment = await prisma.$transaction(async (tx) => {
    const newComment = await tx.boardComment.create({
      data: {
        postId,
        authorId: userId,
        authorName,
        content,
      },
    });

    await tx.boardPost.update({
      where: { id: postId },
      data: { commentCount: { increment: 1 } },
    });

    return newComment;
  });

  return comment;
}

export async function deleteComment(commentId: string, userId: string) {
  const comment = await prisma.boardComment.findUnique({
    where: { id: commentId },
    select: {
      id: true,
      postId: true,
      authorId: true,
      deletedAt: true,
      post: {
        select: {
          boardId: true,
        },
      },
    },
  });

  if (!comment || comment.deletedAt) {
    throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
  }

  // Check if user is the comment author or a board admin/owner
  if (comment.authorId !== userId) {
    const boardMember = await prisma.boardMember.findUnique({
      where: { boardId_userId: { boardId: comment.post.boardId, userId } },
    });

    if (!boardMember || (boardMember.role !== 'owner' && boardMember.role !== 'admin')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'You can only delete your own comments');
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.boardComment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });

    await tx.boardPost.update({
      where: { id: comment.postId },
      data: { commentCount: { decrement: 1 } },
    });
  });
}

// ─── Board Bans ──────────────────────────────────

export async function banUser(boardId: string, userId: string, bannedBy: string, reason?: string) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
  if (!board) throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');

  // Can't ban the board owner
  const ownerMember = await prisma.boardMember.findFirst({
    where: { boardId, userId, role: 'owner' }
  });
  if (ownerMember) throw new AppError(400, 'CANNOT_BAN_OWNER', 'Cannot ban the board owner');

  const existing = await prisma.boardBan.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (existing) throw new AppError(409, 'ALREADY_BANNED', 'User is already banned from this board');

  return prisma.boardBan.create({
    data: { boardId, userId, bannedBy, reason },
  });
}

export async function unbanUser(boardId: string, userId: string) {
  const ban = await prisma.boardBan.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (!ban) throw new AppError(404, 'BAN_NOT_FOUND', 'Ban not found');
  return prisma.boardBan.delete({ where: { id: ban.id } });
}

export async function getBannedUsers(boardId: string, page: number, limit: number) {
  const where = { boardId };
  const [total, bans] = await Promise.all([
    prisma.boardBan.count({ where }),
    prisma.boardBan.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        boardId: true,
        userId: true,
        reason: true,
        bannedBy: true,
        createdAt: true,
        user: { select: { id: true, nickname: true, avatarUrl: true } },
      },
    }),
  ]);
  return { bans, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function isUserBanned(boardId: string, userId: string): Promise<boolean> {
  const ban = await prisma.boardBan.findUnique({ where: { boardId_userId: { boardId, userId } } });
  return !!ban;
}

// ─── Board Ads ──────────────────────────────────

export async function createAd(boardId: string, data: { imageUrl: string; linkUrl: string; title?: string }) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
  if (!board) throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');

  return prisma.boardAd.create({
    data: { boardId, imageUrl: data.imageUrl, linkUrl: data.linkUrl, title: data.title },
  });
}

export async function getAds(boardId: string, includeInactive = false) {
  const where: any = { boardId };
  if (!includeInactive) where.isActive = true;

  return prisma.boardAd.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      boardId: true,
      imageUrl: true,
      linkUrl: true,
      title: true,
      isActive: true,
      impressionCount: true,
      clickCount: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function updateAd(adId: string, data: { imageUrl?: string; linkUrl?: string; title?: string; isActive?: boolean }) {
  const ad = await prisma.boardAd.findUnique({ where: { id: adId }, select: { id: true } });
  if (!ad) throw new AppError(404, 'AD_NOT_FOUND', 'Ad not found');

  return prisma.boardAd.update({ where: { id: adId }, data });
}

export async function deleteAd(adId: string) {
  const ad = await prisma.boardAd.findUnique({ where: { id: adId }, select: { id: true } });
  if (!ad) throw new AppError(404, 'AD_NOT_FOUND', 'Ad not found');

  return prisma.boardAd.delete({ where: { id: adId } });
}

export async function trackAdImpression(adId: string) {
  return prisma.boardAd.update({
    where: { id: adId },
    data: { impressionCount: { increment: 1 } },
  });
}

export async function trackAdClick(adId: string) {
  return prisma.boardAd.update({
    where: { id: adId },
    data: { clickCount: { increment: 1 } },
  });
}

export async function getAdStats(boardId: string) {
  const ads = await prisma.boardAd.findMany({
    where: { boardId },
    select: {
      id: true,
      title: true,
      imageUrl: true,
      isActive: true,
      impressionCount: true,
      clickCount: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  const totals = ads.reduce(
    (acc, ad) => ({
      totalImpressions: acc.totalImpressions + ad.impressionCount,
      totalClicks: acc.totalClicks + ad.clickCount,
    }),
    { totalImpressions: 0, totalClicks: 0 },
  );

  return { ads, ...totals };
}

export async function getBoardStaff(boardId: string) {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    select: { id: true },
  });

  if (!board) {
    throw new AppError(404, 'BOARD_NOT_FOUND', 'Board not found');
  }

  return prisma.boardMember.findMany({
    where: {
      boardId,
      role: { in: ['owner', 'admin'] },
    },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
    select: {
      id: true,
      userId: true,
      role: true,
      joinedAt: true,
      user: {
        select: {
          id: true,
          nickname: true,
          avatarUrl: true,
          uniqueTag: true,
        },
      },
    },
  });
}

export async function getActiveAd(boardId: string) {
  const ads = await prisma.boardAd.findMany({
    where: { boardId, isActive: true },
    select: {
      id: true,
      imageUrl: true,
      linkUrl: true,
      title: true,
    },
  });

  if (ads.length === 0) return null;

  // Random selection
  const ad = ads[Math.floor(Math.random() * ads.length)];

  // Track impression (fire and forget)
  prisma.boardAd.update({
    where: { id: ad.id },
    data: { impressionCount: { increment: 1 } },
  }).catch(() => {});

  return ad;
}
