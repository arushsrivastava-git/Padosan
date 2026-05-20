import { create } from "zustand";

import { api, getApiErrorMessage } from "../api";

export type FeedPostType =
  | "GENERAL"
  | "ALERT"
  | "RECOMMENDATION"
  | "MARKETPLACE"
  | "EVENT"
  | "POLL";

export type FeedAuthor = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
};

export type FeedPollOption = {
  id: string;
  text: string;
  voteCount: number;
  hasVoted: boolean;
};

export type FeedItem = {
  id: string;
  title: string | null;
  bodyPreview: string;
  type: FeedPostType;
  imageUrls: string[];
  commentCount: number;
  pinnedUntil: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: FeedAuthor;
  pollOptions?: FeedPollOption[];
  isOwnPost?: boolean;
  isOptimistic?: boolean;
};

export type FeedPostDetail = FeedItem & {
  body: string;
};

export type CommentItem = {
  id: string;
  body: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  author: FeedAuthor;
  isOwnComment?: boolean;
};

export type ReportReason = "SPAM" | "SAFETY" | "ABUSE" | "MISINFO" | "OTHER";

type FeedPageInfo = {
  hasNextPage: boolean;
  nextCursor: string | null;
  limit: number;
};

type FeedResponse = {
  items: FeedItem[];
  pageInfo: FeedPageInfo;
};

type CreateFeedPostResponse = {
  item: FeedItem;
};

type FeedPostDetailResponse = {
  item: FeedPostDetail;
};

type CommentListResponse = {
  items: CommentItem[];
};

type CreateCommentResponse = {
  item: CommentItem;
};

type FetchFeedOptions = {
  type?: FeedPostType | null;
  limit?: number;
};

export type CreateFeedPostInput = {
  title?: string | null;
  body: string;
  type?: FeedPostType;
  imageUrls?: string[];
  anonymous?: boolean;
  pollOptions?: string[];
};

export type UpdateFeedPostInput = {
  title?: string | null;
  body?: string;
  type?: FeedPostType;
  imageUrls?: string[];
};

type OptimisticPostInput = {
  title?: string | null;
  body: string;
  type?: FeedPostType;
  imageUrls?: string[];
  author: FeedAuthor;
  tempId?: string;
};

type FeedState = {
  items: FeedItem[];
  pageInfo: FeedPageInfo;
  activeType: FeedPostType | null;
  isInitialLoading: boolean;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  selectedPost: FeedPostDetail | null;
  comments: CommentItem[];
  isPostLoading: boolean;
  isCommentsLoading: boolean;
  error: string | null;
  fetchFirstPage: (options?: FetchFeedOptions) => Promise<void>;
  refresh: () => Promise<void>;
  fetchNextPage: () => Promise<void>;
  createPost: (post: CreateFeedPostInput) => Promise<FeedItem>;
  votePoll: (postId: string, optionId: string) => Promise<FeedPollOption[]>;
  fetchPost: (postId: string) => Promise<FeedPostDetail>;
  updatePost: (postId: string, input: UpdateFeedPostInput) => Promise<FeedPostDetail>;
  deletePost: (postId: string) => Promise<void>;
  fetchComments: (postId: string) => Promise<CommentItem[]>;
  createComment: (postId: string, body: string, parentCommentId?: string) => Promise<CommentItem>;
  reportPost: (postId: string, reason: ReportReason, details?: string) => Promise<void>;
  clearSelectedPost: () => void;
  prependOptimisticPost: (post: OptimisticPostInput) => string;
  replaceOptimisticPost: (tempId: string, savedPost: FeedItem) => void;
  updatePostOptimistically: (postId: string, patch: Partial<Omit<FeedItem, "id">>) => void;
  rollbackOptimisticPost: (tempId: string) => void;
  clear: () => void;
};

const DEFAULT_LIMIT = 15;

const emptyPageInfo: FeedPageInfo = {
  hasNextPage: false,
  nextCursor: null,
  limit: DEFAULT_LIMIT,
};

let latestRequestId = 0;

function buildFeedParams(options: {
  cursor?: string | null;
  limit?: number;
  type?: FeedPostType | null;
}) {
  return {
    limit: options.limit ?? DEFAULT_LIMIT,
    ...(options.cursor ? { cursor: options.cursor } : {}),
    ...(options.type ? { type: options.type } : {}),
  };
}

function mergeById(existing: FeedItem[], incoming: FeedItem[]) {
  const seen = new Set(existing.map((item) => item.id));
  return [...existing, ...incoming.filter((item) => !seen.has(item.id))];
}

function bodyPreview(body: string) {
  const trimmed = body.trim();
  return trimmed.length > 360 ? `${trimmed.slice(0, 360).trimEnd()}...` : trimmed;
}

export const useFeedStore = create<FeedState>((set, get) => ({
  items: [],
  pageInfo: emptyPageInfo,
  activeType: null,
  isInitialLoading: false,
  isRefreshing: false,
  isLoadingMore: false,
  selectedPost: null,
  comments: [],
  isPostLoading: false,
  isCommentsLoading: false,
  error: null,

  fetchFirstPage: async (options = {}) => {
    const requestId = ++latestRequestId;
    const type = options.type ?? null;

    set((state) => ({
      activeType: type,
      isInitialLoading: state.items.length === 0,
      isRefreshing: state.items.length > 0,
      isLoadingMore: false,
      error: null,
    }));

    try {
      const response = await api.get<FeedResponse>("/feed", {
        params: buildFeedParams({
          limit: options.limit,
          type,
        }),
      });

      if (requestId !== latestRequestId) {
        return;
      }

      set({
        items: response.data.items,
        pageInfo: response.data.pageInfo,
        isInitialLoading: false,
        isRefreshing: false,
        error: null,
      });
    } catch (error) {
      if (requestId !== latestRequestId) {
        return;
      }

      set({
        isInitialLoading: false,
        isRefreshing: false,
        error: getApiErrorMessage(error, "Could not load neighborhood feed."),
      });
      throw error;
    }
  },

  refresh: async () => {
    const { activeType } = get();
    await get().fetchFirstPage({ type: activeType });
  },

  fetchNextPage: async () => {
    const state = get();

    if (
      state.isInitialLoading ||
      state.isRefreshing ||
      state.isLoadingMore ||
      !state.pageInfo.hasNextPage ||
      !state.pageInfo.nextCursor
    ) {
      return;
    }

    const requestId = ++latestRequestId;
    set({ isLoadingMore: true, error: null });

    try {
      const response = await api.get<FeedResponse>("/feed", {
        params: buildFeedParams({
          cursor: state.pageInfo.nextCursor,
          limit: state.pageInfo.limit,
          type: state.activeType,
        }),
      });

      if (requestId !== latestRequestId) {
        return;
      }

      set((current) => ({
        items: mergeById(current.items, response.data.items),
        pageInfo: response.data.pageInfo,
        isLoadingMore: false,
        error: null,
      }));
    } catch (error) {
      if (requestId !== latestRequestId) {
        return;
      }

      set({
        isLoadingMore: false,
        error: getApiErrorMessage(error, "Could not load more posts."),
      });
      throw error;
    }
  },

  createPost: async (post) => {
    set({ error: null });

    try {
      const response = await api.post<CreateFeedPostResponse>("/feed", {
        title: post.title,
        body: post.body,
        type: post.type ?? "GENERAL",
        imageUrls: post.imageUrls ?? [],
        isAnonymous: post.anonymous ?? false,
        ...(post.pollOptions ? { pollOptions: post.pollOptions } : {}),
      });
      const savedPost = response.data.item;

      set((state) => ({
        items:
          state.activeType && state.activeType !== savedPost.type
            ? state.items
            : [savedPost, ...state.items.filter((item) => item.id !== savedPost.id)],
      }));

      return savedPost;
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Could not publish post."),
      });
      throw error;
    }
  },

  votePoll: async (postId, optionId) => {
    const response = await api.post<{ pollOptions: FeedPollOption[] }>(`/feed/${postId}/poll/vote`, { optionId });
    const pollOptions = response.data.pollOptions;

    set((state) => ({
      items: state.items.map((item) =>
        item.id === postId ? { ...item, pollOptions } : item,
      ),
      selectedPost:
        state.selectedPost?.id === postId
          ? { ...state.selectedPost, pollOptions }
          : state.selectedPost,
    }));

    return pollOptions;
  },

  fetchPost: async (postId) => {
    set({ isPostLoading: true, error: null });

    try {
      const response = await api.get<FeedPostDetailResponse>(`/feed/${postId}`);

      set({
        selectedPost: response.data.item,
        isPostLoading: false,
        error: null,
      });

      return response.data.item;
    } catch (error) {
      set({
        isPostLoading: false,
        error: getApiErrorMessage(error, "Could not load post."),
      });
      throw error;
    }
  },

  updatePost: async (postId, input) => {
    set({ error: null });

    try {
      const response = await api.patch<FeedPostDetailResponse>(`/feed/${postId}`, input);
      const updatedPost = response.data.item;

      set((state) => ({
        selectedPost: state.selectedPost?.id === postId ? updatedPost : state.selectedPost,
        items: state.items.map((item) =>
          item.id === postId
            ? {
                ...item,
                ...updatedPost,
                bodyPreview: updatedPost.bodyPreview,
              }
            : item,
        ),
        error: null,
      }));

      return updatedPost;
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Could not update post."),
      });
      throw error;
    }
  },

  deletePost: async (postId) => {
    set({ error: null });

    try {
      await api.delete(`/feed/${postId}`);

      set((state) => ({
        selectedPost: state.selectedPost?.id === postId ? null : state.selectedPost,
        comments: state.selectedPost?.id === postId ? [] : state.comments,
        items: state.items.filter((item) => item.id !== postId),
        error: null,
      }));
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Could not delete post."),
      });
      throw error;
    }
  },

  fetchComments: async (postId) => {
    set({ isCommentsLoading: true, error: null });

    try {
      const response = await api.get<CommentListResponse>(`/feed/${postId}/comments`);

      set({
        comments: response.data.items,
        isCommentsLoading: false,
        error: null,
      });

      return response.data.items;
    } catch (error) {
      set({
        isCommentsLoading: false,
        error: getApiErrorMessage(error, "Could not load comments."),
      });
      throw error;
    }
  },

  createComment: async (postId, body, parentCommentId) => {
    set({ error: null });

    try {
      const response = await api.post<CreateCommentResponse>(`/feed/${postId}/comments`, {
        body,
        parentCommentId,
      });
      const comment = response.data.item;

      set((state) => ({
        comments: [...state.comments, comment],
        selectedPost:
          state.selectedPost?.id === postId
            ? {
                ...state.selectedPost,
                commentCount: state.selectedPost.commentCount + 1,
              }
            : state.selectedPost,
        items: state.items.map((item) =>
          item.id === postId ? { ...item, commentCount: item.commentCount + 1 } : item,
        ),
        error: null,
      }));

      return comment;
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Could not add comment."),
      });
      throw error;
    }
  },

  reportPost: async (postId, reason, details) => {
    set({ error: null });

    try {
      await api.post(`/feed/${postId}/report`, {
        reason,
        details,
      });
      set({ error: null });
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Could not submit report."),
      });
      throw error;
    }
  },

  clearSelectedPost: () => {
    set({
      selectedPost: null,
      comments: [],
      isPostLoading: false,
      isCommentsLoading: false,
    });
  },

  prependOptimisticPost: (post) => {
    const now = new Date().toISOString();
    const tempId =
      post.tempId ?? `optimistic:${Date.now()}:${Math.random().toString(36).slice(2)}`;

    const optimisticPost: FeedItem = {
      id: tempId,
      title: post.title ?? null,
      bodyPreview: bodyPreview(post.body),
      type: post.type ?? "GENERAL",
      imageUrls: post.imageUrls ?? [],
      commentCount: 0,
      pinnedUntil: null,
      expiresAt: null,
      createdAt: now,
      updatedAt: now,
      author: post.author,
      isOwnPost: true,
      isOptimistic: true,
    };

    set((state) => ({
      items: [optimisticPost, ...state.items],
    }));

    return tempId;
  },

  replaceOptimisticPost: (tempId, savedPost) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === tempId ? { ...savedPost, isOptimistic: false } : item,
      ),
    }));
  },

  updatePostOptimistically: (postId, patch) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.id === postId ? { ...item, ...patch, isOptimistic: true } : item,
      ),
    }));
  },

  rollbackOptimisticPost: (tempId) => {
    set((state) => ({
      items: state.items.filter((item) => item.id !== tempId),
    }));
  },

  clear: () => {
    latestRequestId += 1;
    set({
      items: [],
      pageInfo: emptyPageInfo,
      activeType: null,
      isInitialLoading: false,
      isRefreshing: false,
      isLoadingMore: false,
      selectedPost: null,
      comments: [],
      isPostLoading: false,
      isCommentsLoading: false,
      error: null,
    });
  },
}));
