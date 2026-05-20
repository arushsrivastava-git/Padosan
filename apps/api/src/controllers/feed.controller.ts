import { PostStatus, PostType, type Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { z, type ZodIssue } from "zod";

import { requireAuth } from "./auth.controller.js";
import { prisma } from "../lib/prisma.js";

const router = Router();

const DEFAULT_PAGE_SIZE = 15;
const MAX_PAGE_SIZE = 30;
const BODY_PREVIEW_CHARS = 360;
const MAX_POST_BODY_CHARS = 5_000;
const MAX_POST_IMAGES = 4;
const MAX_COMMENT_BODY_CHARS = 2_000;
const REPORT_REASONS = ["SPAM", "SAFETY", "ABUSE", "MISINFO", "OTHER"] as const;

type AuthenticatedRequest = Request & {
  auth?: {
    userId: string;
    role: string;
    neighborhoodId: string | null;
  };
};

type FeedAuth = {
  userId: string;
  role: string;
  neighborhoodId: string;
};

type FeedCursor = {
  id: string;
  createdAt: Date;
};

class HttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

const optionalTrimmedString = z.preprocess((value) => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}, z.string().optional());

const feedQuerySchema = z
  .object({
    /**
     * Keep default page sizes modest. On 2G/3G links, many small responses feel
     * faster and are easier to retry than one large payload with heavy joins.
     */
    limit: z.preprocess((value) => {
      if (value === undefined) {
        return undefined;
      }

      return typeof value === "string" ? value.trim() : value;
    }, z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)),
    cursor: optionalTrimmedString.pipe(z.string().min(8).max(512).optional()),
    type: z
      .preprocess((value) => {
        if (value === undefined || value === "") {
          return undefined;
        }

        return typeof value === "string" ? value.trim().toUpperCase() : value;
      }, z.nativeEnum(PostType).optional()),
  })
  .strict();

const createPostSchema = z
  .object({
    title: z.preprocess((value) => {
      if (value === undefined || value === null) {
        return undefined;
      }

      if (typeof value !== "string") {
        return value;
      }

      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }, z.string().max(140).optional()),
    body: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }

      return value.trim();
    }, z.string().min(1).max(MAX_POST_BODY_CHARS)),
    type: z
      .preprocess((value) => {
        if (value === undefined || value === "") {
          return undefined;
        }

        return typeof value === "string" ? value.trim().toUpperCase() : value;
      }, z.nativeEnum(PostType).optional())
      .default(PostType.GENERAL),
    imageUrls: z
      .array(z.string().trim().url().max(2_048))
      .max(MAX_POST_IMAGES)
      .optional()
      .default([]),
    isAnonymous: z.boolean().optional().default(false),
    pollOptions: z
      .array(
        z.preprocess(
          (v) => (typeof v === "string" ? v.trim() : v),
          z.string().min(1).max(200),
        ),
      )
      .min(2)
      .max(10)
      .optional(),
  })
  .strict()
  .refine(
    (data) => data.type !== PostType.POLL || (data.pollOptions && data.pollOptions.length >= 2),
    { message: "Poll posts require at least 2 options.", path: ["pollOptions"] },
  );

const updatePostSchema = z
  .object({
    title: z.preprocess((value) => {
      if (value === undefined) {
        return undefined;
      }

      if (value === null) {
        return null;
      }

      if (typeof value !== "string") {
        return value;
      }

      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }, z.string().max(140).nullable().optional()),
    body: z.preprocess((value) => {
      if (value === undefined) {
        return undefined;
      }

      if (typeof value !== "string") {
        return value;
      }

      return value.trim();
    }, z.string().min(1).max(MAX_POST_BODY_CHARS).optional()),
    type: z.preprocess((value) => {
      if (value === undefined || value === "") {
        return undefined;
      }

      return typeof value === "string" ? value.trim().toUpperCase() : value;
    }, z.nativeEnum(PostType).optional()),
    imageUrls: z.array(z.string().trim().url().max(2_048)).max(MAX_POST_IMAGES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one post field is required.",
  });

const paramsSchema = z.object({
  id: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
});

const createCommentSchema = z
  .object({
    body: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }

      return value.trim();
    }, z.string().min(1).max(MAX_COMMENT_BODY_CHARS)),
    parentCommentId: z
      .preprocess((value) => {
        if (value === undefined || value === null || value === "") {
          return undefined;
        }

        return typeof value === "string" ? value.trim() : value;
      }, z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/).optional()),
  })
  .strict();

const reportPostSchema = z
  .object({
    reason: z.preprocess((value) => {
      if (typeof value !== "string") {
        return value;
      }

      return value.trim().toUpperCase();
    }, z.enum(REPORT_REASONS)),
    details: z.preprocess((value) => {
      if (value === undefined || value === null) {
        return undefined;
      }

      if (typeof value !== "string") {
        return value;
      }

      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }, z.string().max(500).optional()),
  })
  .strict();

const cursorPayloadSchema = z.object({
  // Server-generated Prisma IDs are currently cuid strings. Keep the accepted
  // set slightly wider so future cuid2/uuid migrations do not break old apps.
  id: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  createdAt: z.string().datetime(),
});

function zodIssueToMessage(issue: ZodIssue) {
  const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

function parseFeedQuery(query: unknown) {
  const parsed = feedQuerySchema.safeParse(query);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_FEED_QUERY",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseCreatePostBody(body: unknown) {
  const parsed = createPostSchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_POST",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseUpdatePostBody(body: unknown) {
  const parsed = updatePostSchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_POST",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseParams(params: unknown) {
  const parsed = paramsSchema.safeParse(params);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_POST_ID",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseCreateCommentBody(body: unknown) {
  const parsed = createCommentSchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_COMMENT",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function parseReportPostBody(body: unknown) {
  const parsed = reportPostSchema.safeParse(body);

  if (!parsed.success) {
    throw new HttpError(
      400,
      "INVALID_REPORT",
      parsed.error.issues.map(zodIssueToMessage).join("; "),
    );
  }

  return parsed.data;
}

function encodeCursor(post: { id: string; createdAt: Date }) {
  return Buffer.from(
    JSON.stringify({
      id: post.id,
      createdAt: post.createdAt.toISOString(),
    }),
  ).toString("base64url");
}

function decodeCursor(cursor: string | undefined): FeedCursor | null {
  if (!cursor) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    const parsed = cursorPayloadSchema.safeParse(payload);

    if (!parsed.success) {
      throw new Error("Invalid cursor payload.");
    }

    return {
      id: parsed.data.id,
      createdAt: new Date(parsed.data.createdAt),
    };
  } catch {
    throw new HttpError(400, "INVALID_CURSOR", "The feed cursor is invalid or expired.");
  }
}

function buildPostWhere(params: {
  neighborhoodId: string;
  cursor: FeedCursor | null;
  type?: PostType;
  now: Date;
}): Prisma.PostWhereInput {
  const clauses: Prisma.PostWhereInput[] = [
    {
      // Expired content should disappear without waiting for a cleanup job.
      OR: [{ expiresAt: null }, { expiresAt: { gt: params.now } }],
    },
  ];

  if (params.cursor) {
    clauses.push({
      /**
       * Keyset pagination for ORDER BY createdAt DESC, id DESC.
       *
       * This avoids OFFSET scans, so page 500 is not materially slower than
       * page 1 as long as the composite feed index exists.
       */
      OR: [
        { createdAt: { lt: params.cursor.createdAt } },
        {
          createdAt: params.cursor.createdAt,
          id: { lt: params.cursor.id },
        },
      ],
    });
  }

  return {
    neighborhoodId: params.neighborhoodId,
    status: PostStatus.ACTIVE,
    deletedAt: null,
    ...(params.type ? { type: params.type } : {}),
    AND: clauses,
  };
}

function toFeedItem(post: FeedPostRecord, viewerUserId: string, viewerVotedOptionId?: string | null) {
  const trimmedBody = post.body.trim();
  const bodyPreview =
    trimmedBody.length > BODY_PREVIEW_CHARS
      ? `${trimmedBody.slice(0, BODY_PREVIEW_CHARS).trimEnd()}...`
      : trimmedBody;

  const isOwnPost = post.author.id === viewerUserId;

  return {
    id: post.id,
    title: post.title,
    bodyPreview,
    type: post.type,
    imageUrls: post.imageUrls.slice(0, 4),
    isAnonymous: post.isAnonymous,
    commentCount: post._count.comments,
    pinnedUntil: post.pinnedUntil,
    expiresAt: post.expiresAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    author: post.isAnonymous
      ? { id: "anonymous", displayName: "Anonymous", avatarUrl: null }
      : {
          id: post.author.id,
          displayName: post.author.displayName ?? post.author.name ?? "Padosan member",
          avatarUrl: post.author.avatarUrl,
        },
    isOwnPost,
    pollOptions: post.pollOptions.length > 0
      ? post.pollOptions.map((opt) => ({
          id: opt.id,
          text: opt.text,
          voteCount: opt._count.votes,
          hasVoted: opt.id === viewerVotedOptionId,
        }))
      : undefined,
  };
}

function toPostDetail(post: FeedPostRecord, viewerUserId: string, viewerVotedOptionId?: string | null) {
  return {
    ...toFeedItem(post, viewerUserId, viewerVotedOptionId),
    body: post.body,
  };
}

async function fetchViewerVotes(postIds: string[], userId: string): Promise<Map<string, string>> {
  const votes = await prisma.pollVote.findMany({
    where: { postId: { in: postIds }, userId },
    select: { postId: true, pollOptionId: true },
  });
  return new Map(votes.map((v) => [v.postId, v.pollOptionId]));
}

function toCommentItem(comment: {
  id: string;
  body: string;
  parentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    name: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  };
}, viewerUserId: string) {
  return {
    id: comment.id,
    body: comment.body,
    parentId: comment.parentId,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    author: {
      id: comment.author.id,
      displayName: comment.author.displayName ?? comment.author.name ?? "Padosan member",
      avatarUrl: comment.author.avatarUrl,
    },
    isOwnComment: comment.author.id === viewerUserId,
  };
}

function assertFeedAuth(auth: AuthenticatedRequest["auth"], actionLabel: string): FeedAuth {
  if (!auth) {
    throw new HttpError(401, "MISSING_TOKEN", "Authorization token is required.");
  }

  if (!auth.neighborhoodId) {
    throw new HttpError(
      409,
      "NEIGHBORHOOD_REQUIRED",
      `Join a verified neighborhood before ${actionLabel}.`,
    );
  }

  return {
    userId: auth.userId,
    role: auth.role,
    neighborhoodId: auth.neighborhoodId,
  };
}

const postSelect = {
  id: true,
  title: true,
  body: true,
  type: true,
  imageUrls: true,
  isAnonymous: true,
  pinnedUntil: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  author: {
    select: {
      id: true,
      name: true,
      displayName: true,
      avatarUrl: true,
    },
  },
  pollOptions: {
    select: {
      id: true,
      text: true,
      order: true,
      _count: { select: { votes: true } },
    },
    orderBy: { order: "asc" as const },
  },
  _count: {
    select: {
      comments: {
        where: {
          deletedAt: null,
        },
      },
    },
  },
} as const satisfies Prisma.PostSelect;

type FeedPostRecord = Prisma.PostGetPayload<{ select: typeof postSelect }>;

const getNeighborhoodFeed = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "viewing the feed");

  const query = parseFeedQuery(req.query);
  const cursor = decodeCursor(query.cursor);
  const now = new Date();

  const posts = await prisma.post.findMany({
    where: buildPostWhere({
      neighborhoodId: auth.neighborhoodId,
      cursor,
      type: query.type,
      now,
    }),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    select: postSelect,
  });

  const hasNextPage = posts.length > query.limit;
  const pagePosts = hasNextPage ? posts.slice(0, query.limit) : posts;
  const lastPost = pagePosts.length > 0 ? pagePosts[pagePosts.length - 1] : null;

  const pollPostIds = pagePosts.filter((p) => p.type === PostType.POLL).map((p) => p.id);
  const viewerVotes = pollPostIds.length > 0 ? await fetchViewerVotes(pollPostIds, auth.userId) : new Map<string, string>();

  res.status(200).json({
    items: pagePosts.map((post) => toFeedItem(post, auth.userId, viewerVotes.get(post.id))),
    pageInfo: {
      hasNextPage,
      nextCursor: hasNextPage && lastPost ? encodeCursor(lastPost) : null,
      limit: query.limit,
    },
  });
});

const createNeighborhoodPost = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "posting to the feed");

  const input = parseCreatePostBody(req.body);

  const post = await prisma.$transaction(async (tx) => {
    const created = await tx.post.create({
      data: {
        title: input.title,
        body: input.body,
        type: input.type,
        imageUrls: input.imageUrls,
        isAnonymous: input.isAnonymous,
        authorId: auth.userId,
        neighborhoodId: auth.neighborhoodId,
      },
      select: { id: true },
    });

    if (input.type === PostType.POLL && input.pollOptions && input.pollOptions.length >= 2) {
      await tx.pollOption.createMany({
        data: input.pollOptions.map((text, order) => ({
          postId: created.id,
          text,
          order,
        })),
      });
    }

    return tx.post.findUniqueOrThrow({ where: { id: created.id }, select: postSelect });
  });

  res.status(201).json({
    item: toFeedItem(post, auth.userId),
  });
});

const getPostDetail = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "viewing the feed");
  const { id } = parseParams(req.params);
  const now = new Date();

  const post = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: postSelect,
  });

  if (!post) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  const viewerVotes = post.type === PostType.POLL ? await fetchViewerVotes([post.id], auth.userId) : new Map<string, string>();

  res.status(200).json({
    item: toPostDetail(post, auth.userId, viewerVotes.get(post.id)),
  });
});

const updatePost = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "editing posts");
  const { id } = parseParams(req.params);
  const input = parseUpdatePostBody(req.body);

  const existingPost = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
    },
    select: {
      id: true,
      authorId: true,
    },
  });

  if (!existingPost) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  if (existingPost.authorId !== auth.userId) {
    throw new HttpError(403, "POST_NOT_OWNED", "You can only edit your own posts.");
  }

  const post = await prisma.post.update({
    where: { id },
    data: input,
    select: postSelect,
  });

  res.status(200).json({
    item: toPostDetail(post, auth.userId),
  });
});

const deletePost = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "deleting posts");
  const { id } = parseParams(req.params);

  const existingPost = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
    },
    select: {
      id: true,
      authorId: true,
    },
  });

  if (!existingPost) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  if (existingPost.authorId !== auth.userId) {
    throw new HttpError(403, "POST_NOT_OWNED", "You can only delete your own posts.");
  }

  await prisma.post.update({
    where: { id },
    data: {
      status: PostStatus.DELETED,
      deletedAt: new Date(),
    },
    select: { id: true },
  });

  res.status(204).send();
});

const listComments = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "viewing comments");
  const { id } = parseParams(req.params);

  const post = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!post) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  const comments = await prisma.comment.findMany({
    where: {
      postId: id,
      deletedAt: null,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true,
      body: true,
      parentId: true,
      createdAt: true,
      updatedAt: true,
      author: {
        select: {
          id: true,
          name: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  });

  res.status(200).json({
    items: comments.map((comment) => toCommentItem(comment, auth.userId)),
  });
});

const createComment = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "commenting");
  const { id } = parseParams(req.params);
  const input = parseCreateCommentBody(req.body);

  const post = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!post) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  if (input.parentCommentId) {
    const parentComment = await prisma.comment.findFirst({
      where: {
        id: input.parentCommentId,
        postId: id,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!parentComment) {
      throw new HttpError(404, "PARENT_COMMENT_NOT_FOUND", "Parent comment was not found.");
    }
  }

  const comment = await prisma.comment.create({
    data: {
      body: input.body,
      postId: id,
      authorId: auth.userId,
      parentId: input.parentCommentId,
    },
    select: {
      id: true,
      body: true,
      parentId: true,
      createdAt: true,
      updatedAt: true,
      author: {
        select: {
          id: true,
          name: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  });

  res.status(201).json({
    item: toCommentItem(comment, auth.userId),
  });
});

const reportPost = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "reporting posts");
  const { id } = parseParams(req.params);
  const input = parseReportPostBody(req.body);

  const post = await prisma.post.findFirst({
    where: {
      id,
      neighborhoodId: auth.neighborhoodId,
      status: PostStatus.ACTIVE,
      deletedAt: null,
    },
    select: {
      id: true,
      authorId: true,
    },
  });

  if (!post) {
    throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  }

  if (post.authorId === auth.userId) {
    throw new HttpError(400, "CANNOT_REPORT_OWN_POST", "You cannot report your own post.");
  }

  const report = await prisma.postReport.upsert({
    where: {
      postId_reporterId: {
        postId: id,
        reporterId: auth.userId,
      },
    },
    create: {
      postId: id,
      reporterId: auth.userId,
      reason: input.reason,
      details: input.details,
    },
    update: {
      reason: input.reason,
      details: input.details,
    },
    select: {
      id: true,
      createdAt: true,
    },
  });

  res.status(202).json({
    report,
  });
});

const castPollVote = asyncHandler(async (req: Request, res: Response) => {
  const auth = assertFeedAuth((req as AuthenticatedRequest).auth, "voting on polls");
  const { id } = parseParams(req.params);

  const optionId = typeof req.body?.optionId === "string" ? req.body.optionId.trim() : null;
  if (!optionId || !/^[A-Za-z0-9_-]{8,64}$/.test(optionId)) {
    throw new HttpError(400, "INVALID_OPTION_ID", "A valid optionId is required.");
  }

  const post = await prisma.post.findFirst({
    where: { id, neighborhoodId: auth.neighborhoodId, status: PostStatus.ACTIVE, deletedAt: null },
    select: { id: true, type: true, pollOptions: { select: { id: true } } },
  });

  if (!post) throw new HttpError(404, "POST_NOT_FOUND", "Post was not found.");
  if (post.type !== PostType.POLL) throw new HttpError(400, "NOT_A_POLL", "This post is not a poll.");
  if (!post.pollOptions.some((o) => o.id === optionId)) {
    throw new HttpError(400, "INVALID_OPTION_ID", "Option does not belong to this poll.");
  }

  const existingVote = await prisma.pollVote.findUnique({
    where: { postId_userId: { postId: id, userId: auth.userId } },
    select: { id: true, pollOptionId: true },
  });

  if (existingVote) {
    if (existingVote.pollOptionId === optionId) {
      // Unvote
      await prisma.pollVote.delete({ where: { id: existingVote.id } });
    } else {
      // Change vote
      await prisma.pollVote.update({ where: { id: existingVote.id }, data: { pollOptionId: optionId } });
    }
  } else {
    await prisma.pollVote.create({ data: { postId: id, pollOptionId: optionId, userId: auth.userId } });
  }

  const updatedOptions = await prisma.pollOption.findMany({
    where: { postId: id },
    select: { id: true, text: true, order: true, _count: { select: { votes: true } } },
    orderBy: { order: "asc" },
  });

  const newVote = await prisma.pollVote.findUnique({
    where: { postId_userId: { postId: id, userId: auth.userId } },
    select: { pollOptionId: true },
  });

  res.status(200).json({
    pollOptions: updatedOptions.map((opt) => ({
      id: opt.id,
      text: opt.text,
      voteCount: opt._count.votes,
      hasVoted: opt.id === newVote?.pollOptionId,
    })),
  });
});

router.get("/", requireAuth, getNeighborhoodFeed);
router.post("/", requireAuth, createNeighborhoodPost);
router.get("/:id", requireAuth, getPostDetail);
router.patch("/:id", requireAuth, updatePost);
router.delete("/:id", requireAuth, deletePost);
router.get("/:id/comments", requireAuth, listComments);
router.post("/:id/comments", requireAuth, createComment);
router.post("/:id/report", requireAuth, reportPost);
router.post("/:id/poll/vote", requireAuth, castPollVote);

export default router;
