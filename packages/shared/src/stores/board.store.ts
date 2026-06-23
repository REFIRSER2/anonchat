import { create } from 'zustand';
import type { Board, BoardPost, BoardComment, BoardPostFilter, BoardBan, BoardAd, BoardCategory } from '../types/board';
import * as boardService from '../services/board.service';

const EMPTY_BOARDS: Board[] = [];
const EMPTY_POSTS: BoardPost[] = [];
const EMPTY_COMMENTS: BoardComment[] = [];
const EMPTY_BANS: BoardBan[] = [];
const EMPTY_ADS: BoardAd[] = [];
const EMPTY_CATEGORIES: BoardCategory[] = [];

export interface BoardState {
  boards: Board[];
  currentBoard: Board | null;
  posts: BoardPost[];
  currentPost: BoardPost | null;
  comments: BoardComment[];
  isOwner: boolean;
  isAdmin: boolean;
  isAppAdmin: boolean;
  bannedUsers: BoardBan[];
  ads: BoardAd[];
  categories: BoardCategory[];
  isLoading: boolean;
  isLoadingPosts: boolean;
  isLoadingComments: boolean;
  error: string | null;
  boardPage: number;
  boardTotalPages: number;
  postPage: number;
  postTotalPages: number;
  commentPage: number;
  commentTotalPages: number;
  postFilter: BoardPostFilter;

  fetchCategories: () => Promise<void>;
  fetchBoards: (params?: { page?: number; search?: string }) => Promise<void>;
  fetchBoard: (boardId: string) => Promise<void>;
  requestBoard: (data: { name: string; description?: string; iconUrl?: string; categoryId?: string }) => Promise<Board>;
  updateBoard: (boardId: string, data: Partial<Pick<Board, 'name' | 'description' | 'iconUrl' | 'bannerUrl' | 'announcement' | 'hotThreshold'>>) => Promise<void>;
  deleteBoard: (boardId: string) => Promise<void>;

  fetchBoardRole: (boardId: string) => Promise<void>;
  banUser: (boardId: string, userId: string, reason?: string) => Promise<void>;
  unbanUser: (boardId: string, userId: string) => Promise<void>;
  fetchBannedUsers: (boardId: string) => Promise<void>;
  fetchAds: (boardId: string) => Promise<void>;
  createAd: (boardId: string, data: { imageUrl: string; linkUrl: string; title?: string }) => Promise<void>;
  updateAd: (boardId: string, adId: string, data: { imageUrl?: string; linkUrl?: string; title?: string; isActive?: boolean }) => Promise<void>;
  deleteAd: (boardId: string, adId: string) => Promise<void>;

  fetchPosts: (boardId: string, params?: { page?: number; filter?: BoardPostFilter }) => Promise<void>;
  fetchPost: (postId: string) => Promise<void>;
  createPost: (boardId: string, data: { title: string; content: string; password?: string }) => Promise<BoardPost>;
  updatePost: (postId: string, data: { title?: string; content?: string; password?: string }) => Promise<void>;
  deletePost: (postId: string, password?: string) => Promise<void>;
  togglePostPin: (postId: string) => Promise<void>;
  togglePostHidden: (postId: string) => Promise<void>;
  votePost: (postId: string) => Promise<{ voted: boolean; voteCount: number }>;

  fetchComments: (postId: string, page?: number) => Promise<void>;
  addComment: (postId: string, content: string) => Promise<void>;
  deleteComment: (commentId: string) => Promise<void>;

  createCategory: (data: { name: string; displayOrder?: number }) => Promise<BoardCategory>;
  updateCategory: (categoryId: string, data: { name?: string; displayOrder?: number; isActive?: boolean }) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  assignBoardToCategory: (boardId: string, categoryId: string) => Promise<void>;
  removeBoardFromCategory: (boardId: string) => Promise<void>;

  setPostFilter: (filter: BoardPostFilter) => void;
  setCurrentBoard: (board: Board | null) => void;
  setCurrentPost: (post: BoardPost | null) => void;
  clearError: () => void;
}

export const useBoardStore = create<BoardState>((set, get) => ({
  boards: EMPTY_BOARDS,
  currentBoard: null,
  posts: EMPTY_POSTS,
  currentPost: null,
  comments: EMPTY_COMMENTS,
  isOwner: false,
  isAdmin: false,
  isAppAdmin: false,
  bannedUsers: EMPTY_BANS,
  ads: EMPTY_ADS,
  categories: EMPTY_CATEGORIES,
  isLoading: false,
  isLoadingPosts: false,
  isLoadingComments: false,
  error: null,
  boardPage: 1,
  boardTotalPages: 1,
  postPage: 1,
  postTotalPages: 1,
  commentPage: 1,
  commentTotalPages: 1,
  postFilter: 'all',

  fetchCategories: async () => {
    try {
      const result = await boardService.getBoardCategories();
      set({ categories: result.data ?? EMPTY_CATEGORIES });
    } catch {
      set({ categories: EMPTY_CATEGORIES });
    }
  },

  fetchBoards: async (params) => {
    set({ isLoading: true, error: null });
    try {
      const result = await boardService.getBoards(params);
      set({
        boards: result.data ?? EMPTY_BOARDS,
        boardPage: (result as any).pagination?.page ?? 1,
        boardTotalPages: (result as any).pagination?.totalPages ?? 1,
        isLoading: false,
      });
    } catch (err: any) {
      set({ isLoading: false, error: err.response?.data?.error?.message ?? 'Failed to fetch boards' });
    }
  },

  fetchBoard: async (boardId) => {
    set({ isLoading: true, error: null });
    try {
      const result = await boardService.getBoard(boardId);
      set({ currentBoard: result.data, isLoading: false });
    } catch (err: any) {
      set({ isLoading: false, error: err.response?.data?.error?.message ?? 'Failed to fetch board' });
    }
  },

  requestBoard: async (data) => {
    const result = await boardService.requestBoard(data);
    return result.data;
  },

  updateBoard: async (boardId, data) => {
    const result = await boardService.updateBoard(boardId, data);
    set({ currentBoard: result.data });
  },

  deleteBoard: async (boardId) => {
    await boardService.deleteBoard(boardId);
    set((s) => ({ boards: s.boards.filter((b) => b.id !== boardId), currentBoard: null }));
  },

  fetchBoardRole: async (boardId) => {
    try {
      // Check app admin status
      let appAdmin = false;
      try {
        const adminResult = await boardService.checkIsAppAdmin();
        appAdmin = adminResult.data.isAppAdmin;
      } catch {
        appAdmin = false;
      }

      // Try fetching banned users list - if 403, we're not board admin/owner
      let boardAdmin = false;
      try {
        await boardService.getBannedUsers(boardId, { page: 1, limit: 1 });
        boardAdmin = true;
      } catch {
        boardAdmin = false;
      }

      const board = get().currentBoard;
      set({
        isAppAdmin: appAdmin,
        isAdmin: boardAdmin || appAdmin,
        isOwner: !!board && boardAdmin,
      });
    } catch {
      set({ isOwner: false, isAdmin: false, isAppAdmin: false });
    }
  },

  banUser: async (boardId, userId, reason) => {
    await boardService.banBoardUser(boardId, userId, reason);
    // Refresh banned users list
    const result = await boardService.getBannedUsers(boardId);
    set({ bannedUsers: result.data ?? EMPTY_BANS });
  },

  unbanUser: async (boardId, userId) => {
    await boardService.unbanBoardUser(boardId, userId);
    set((s) => ({ bannedUsers: s.bannedUsers.filter((b) => b.userId !== userId) }));
  },

  fetchBannedUsers: async (boardId) => {
    try {
      const result = await boardService.getBannedUsers(boardId);
      set({ bannedUsers: result.data ?? EMPTY_BANS });
    } catch {
      set({ bannedUsers: EMPTY_BANS });
    }
  },

  fetchAds: async (boardId) => {
    try {
      const result = await boardService.getAllAds(boardId);
      set({ ads: result.data ?? EMPTY_ADS });
    } catch {
      set({ ads: EMPTY_ADS });
    }
  },

  createAd: async (boardId, data) => {
    const result = await boardService.createBoardAd(boardId, data);
    set((s) => ({ ads: [result.data, ...s.ads] }));
  },

  updateAd: async (boardId, adId, data) => {
    const result = await boardService.updateBoardAd(boardId, adId, data);
    set((s) => ({ ads: s.ads.map((a) => a.id === adId ? result.data : a) }));
  },

  deleteAd: async (boardId, adId) => {
    await boardService.deleteBoardAd(boardId, adId);
    set((s) => ({ ads: s.ads.filter((a) => a.id !== adId) }));
  },

  fetchPosts: async (boardId, params) => {
    set({ isLoadingPosts: true, error: null });
    const filter = params?.filter ?? get().postFilter;
    try {
      const result = await boardService.getBoardPosts(boardId, { page: params?.page, filter });
      set({
        posts: result.data ?? EMPTY_POSTS,
        postPage: (result as any).pagination?.page ?? 1,
        postTotalPages: (result as any).pagination?.totalPages ?? 1,
        postFilter: filter,
        isLoadingPosts: false,
      });
    } catch (err: any) {
      set({ isLoadingPosts: false, error: err.response?.data?.error?.message ?? 'Failed to fetch posts' });
    }
  },

  fetchPost: async (postId) => {
    set({ isLoadingPosts: true, error: null });
    try {
      const result = await boardService.getBoardPost(postId);
      set({ currentPost: result.data, isLoadingPosts: false });
    } catch (err: any) {
      set({ isLoadingPosts: false, error: err.response?.data?.error?.message ?? 'Failed to fetch post' });
    }
  },

  createPost: async (boardId, data) => {
    const result = await boardService.createBoardPost(boardId, data);
    return result.data;
  },

  updatePost: async (postId, data) => {
    const result = await boardService.updateBoardPost(postId, data);
    set({ currentPost: result.data });
  },

  deletePost: async (postId, password) => {
    await boardService.deleteBoardPost(postId, password);
    set((s) => ({
      posts: s.posts.filter((p) => p.id !== postId),
      currentPost: s.currentPost?.id === postId ? null : s.currentPost,
    }));
  },

  togglePostPin: async (postId) => {
    const result = await boardService.togglePostPin(postId);
    const updated = result.data;
    set((s) => ({
      posts: s.posts.map((p) => (p.id === postId ? { ...p, isPinned: updated.isPinned } : p)),
      currentPost: s.currentPost?.id === postId ? { ...s.currentPost, isPinned: updated.isPinned } : s.currentPost,
    }));
  },

  togglePostHidden: async (postId) => {
    const result = await boardService.togglePostHidden(postId);
    const updated = result.data;
    set((s) => ({
      posts: s.posts.map((p) => (p.id === postId ? { ...p, isHidden: updated.isHidden } : p)),
      currentPost: s.currentPost?.id === postId ? { ...s.currentPost, isHidden: updated.isHidden } : s.currentPost,
    }));
  },

  votePost: async (postId) => {
    const result = await boardService.voteBoardPost(postId);
    const { voted, voteCount } = result.data;
    set((s) => ({
      posts: s.posts.map((p) => (p.id === postId ? { ...p, voteCount } : p)),
      currentPost: s.currentPost?.id === postId ? { ...s.currentPost, voteCount } : s.currentPost,
    }));
    return { voted, voteCount };
  },

  fetchComments: async (postId, page = 1) => {
    set({ isLoadingComments: true });
    try {
      const result = await boardService.getBoardComments(postId, { page });
      set({
        comments: result.data ?? EMPTY_COMMENTS,
        commentPage: (result as any).pagination?.page ?? 1,
        commentTotalPages: (result as any).pagination?.totalPages ?? 1,
        isLoadingComments: false,
      });
    } catch {
      set({ isLoadingComments: false, comments: EMPTY_COMMENTS });
    }
  },

  addComment: async (postId, content) => {
    const result = await boardService.addBoardComment(postId, content);
    set((s) => ({
      comments: [...s.comments, result.data],
      currentPost: s.currentPost?.id === postId
        ? { ...s.currentPost, commentCount: s.currentPost.commentCount + 1 }
        : s.currentPost,
    }));
  },

  deleteComment: async (commentId) => {
    await boardService.deleteBoardComment(commentId);
    set((s) => {
      const comment = s.comments.find((c) => c.id === commentId);
      return {
        comments: s.comments.filter((c) => c.id !== commentId),
        currentPost: s.currentPost && comment
          ? { ...s.currentPost, commentCount: Math.max(0, s.currentPost.commentCount - 1) }
          : s.currentPost,
      };
    });
  },

  createCategory: async (data) => {
    const result = await boardService.createBoardCategory(data);
    set((s) => ({ categories: [...s.categories, result.data].sort((a, b) => a.displayOrder - b.displayOrder) }));
    return result.data;
  },

  updateCategory: async (categoryId, data) => {
    const result = await boardService.updateBoardCategory(categoryId, data);
    set((s) => ({
      categories: s.categories.map((c) => (c.id === categoryId ? result.data : c)).sort((a, b) => a.displayOrder - b.displayOrder),
    }));
  },

  deleteCategory: async (categoryId) => {
    await boardService.deleteBoardCategory(categoryId);
    set((s) => ({ categories: s.categories.filter((c) => c.id !== categoryId) }));
  },

  assignBoardToCategory: async (boardId, categoryId) => {
    await boardService.assignBoardToCategory(boardId, categoryId);
  },

  removeBoardFromCategory: async (boardId) => {
    await boardService.removeBoardFromCategory(boardId);
  },

  setPostFilter: (filter) => set({ postFilter: filter }),
  setCurrentBoard: (board) => set({ currentBoard: board }),
  setCurrentPost: (post) => set({ currentPost: post }),
  clearError: () => set({ error: null }),
}));
