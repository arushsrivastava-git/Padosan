"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import {
  useFeedStore,
  type CommentItem,
  type FeedPostDetail,
  type FeedPostType,
  type ReportReason,
} from "@padosan/client";

type PostDetailPanelProps = {
  postId: string;
  onClose: () => void;
};

const postTypeOptions: Array<{ label: string; value: FeedPostType }> = [
  { label: "General", value: "GENERAL" },
  { label: "Heads up", value: "ALERT" },
  { label: "Recommendation", value: "RECOMMENDATION" },
  { label: "Bazaar", value: "MARKETPLACE" },
  { label: "Event", value: "EVENT" },
  { label: "Poll", value: "POLL" },
];

const reportOptions: Array<{ label: string; value: ReportReason }> = [
  { label: "Spam", value: "SPAM" },
  { label: "Safety concern", value: "SAFETY" },
  { label: "Abuse", value: "ABUSE" },
  { label: "Misleading", value: "MISINFO" },
  { label: "Other", value: "OTHER" },
];

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function PollBlock({ post }: { post: FeedPostDetail }) {
  const votePoll = useFeedStore((state) => state.votePoll);
  const options = post.pollOptions ?? [];
  const totalVotes = options.reduce((n, o) => n + o.voteCount, 0);
  const hasVoted = options.some((o) => o.hasVoted);

  return (
    <div className="space-y-2">
      {options.map((opt) => {
        const pct = totalVotes > 0 ? Math.round((opt.voteCount / totalVotes) * 100) : 0;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => void votePoll(post.id, opt.id)}
            className={`relative w-full overflow-hidden rounded border px-3 py-2.5 text-left text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-primary/30 ${
              opt.hasVoted
                ? "border-brand-primary/40 text-brand-primary"
                : "border-white/[0.08] text-main hover:border-brand-primary/30"
            }`}
          >
            {hasVoted ? (
              <span
                className={`absolute inset-y-0 left-0 transition-all ${opt.hasVoted ? "bg-brand-primary/[0.12]" : "bg-white/[0.03]"}`}
                style={{ width: `${pct}%` }}
              />
            ) : null}
            <span className="relative flex items-center justify-between gap-2">
              <span>{opt.text}</span>
              {hasVoted ? <span className="shrink-0 text-xs font-normal text-sub">{pct}%</span> : null}
            </span>
          </button>
        );
      })}
      <p className="text-[11px] font-light text-sub">
        {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
      </p>
    </div>
  );
}

function CommentList({ comments }: { comments: CommentItem[] }) {
  const { roots, repliesByParent } = useMemo(() => {
    const replies = new Map<string, CommentItem[]>();
    const rootComments: CommentItem[] = [];
    for (const comment of comments) {
      if (!comment.parentId) {
        rootComments.push(comment);
        continue;
      }
      replies.set(comment.parentId, [...(replies.get(comment.parentId) ?? []), comment]);
    }
    return { roots: rootComments, repliesByParent: replies };
  }, [comments]);

  if (comments.length === 0) {
    return <p className="text-xs font-light text-sub">No comments yet.</p>;
  }

  return (
    <div className="space-y-3">
      {roots.map((comment) => (
        <article
          key={comment.id}
          className="rounded border border-white/[0.06] bg-surface-raised px-4 py-3"
        >
          <div className="flex items-center justify-between gap-3">
            <h4 className="truncate text-xs font-semibold text-main">
              {comment.author.displayName}
            </h4>
            <time className="shrink-0 text-[10px] text-sub" dateTime={comment.createdAt} suppressHydrationWarning>
              {formatDate(comment.createdAt)}
            </time>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-sm font-light leading-6 text-main/75">
            {comment.body}
          </p>
          {(repliesByParent.get(comment.id) ?? []).map((reply) => (
            <div key={reply.id} className="mt-3 border-l-2 border-brand-primary/20 pl-3">
              <div className="flex items-center justify-between gap-3">
                <h5 className="truncate text-[11px] font-semibold text-main">
                  {reply.author.displayName}
                </h5>
                <time className="shrink-0 text-[10px] text-sub" dateTime={reply.createdAt} suppressHydrationWarning>
                  {formatDate(reply.createdAt)}
                </time>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-xs font-light leading-6 text-main/70">
                {reply.body}
              </p>
            </div>
          ))}
        </article>
      ))}
    </div>
  );
}

export function PostDetailPanel({ onClose, postId }: PostDetailPanelProps) {
  const selectedPost = useFeedStore((state) => state.selectedPost);
  const comments = useFeedStore((state) => state.comments);
  const isPostLoading = useFeedStore((state) => state.isPostLoading);
  const isCommentsLoading = useFeedStore((state) => state.isCommentsLoading);
  const error = useFeedStore((state) => state.error);
  const fetchPost = useFeedStore((state) => state.fetchPost);
  const fetchComments = useFeedStore((state) => state.fetchComments);
  const createComment = useFeedStore((state) => state.createComment);
  const updatePost = useFeedStore((state) => state.updatePost);
  const deletePost = useFeedStore((state) => state.deletePost);
  const reportPost = useFeedStore((state) => state.reportPost);
  const clearSelectedPost = useFeedStore((state) => state.clearSelectedPost);

  const [commentBody, setCommentBody] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editType, setEditType] = useState<FeedPostType>("GENERAL");
  const [reportReason, setReportReason] = useState<ReportReason>("SPAM");
  const [reportDetails, setReportDetails] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetchPost(postId);
    void fetchComments(postId);
  }, [fetchComments, fetchPost, postId]);

  useEffect(() => {
    if (!selectedPost || selectedPost.id !== postId) return;
    setEditTitle(selectedPost.title ?? "");
    setEditBody(selectedPost.body);
    setEditType(selectedPost.type);
  }, [postId, selectedPost]);

  const handleClose = () => {
    clearSelectedPost();
    onClose();
  };

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!commentBody.trim()) return;
    await createComment(postId, commentBody.trim());
    setCommentBody("");
  };

  const handleEditSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await updatePost(postId, {
      title: editTitle.trim() || null,
      body: editBody.trim(),
      type: editType,
    });
    setIsEditing(false);
    setStatusMessage("Post updated.");
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this post?")) return;
    await deletePost(postId);
    handleClose();
  };

  const handleReportSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await reportPost(postId, reportReason, reportDetails.trim() || undefined);
    setReportDetails("");
    setStatusMessage("Report submitted.");
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/posts/${encodeURIComponent(postId)}`;
    const title = selectedPost?.title ?? "Padosan post";
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    setStatusMessage("Share link copied.");
  };

  const post = selectedPost?.id === postId ? selectedPost : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/72 px-3 py-4 backdrop-blur-md sm:px-6">
      <section
        className="mx-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-white/[0.08] bg-surface"
        role="dialog"
        aria-modal="true"
        aria-label="Post details"
      >
        {/* Dialog header */}
        <header className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.06] px-5">
          <h2 className="truncate text-sm font-semibold text-main">
            {post?.title ?? "Post details"}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="rounded border border-white/[0.08] px-3 py-1.5 text-[11px] font-semibold tracking-[0.1em] uppercase text-sub transition hover:border-white/20 hover:text-main focus:outline-none focus:ring-1 focus:ring-brand-primary"
          >
            Close
          </button>
        </header>

        {/* Scrollable content */}
        <div className="overflow-y-auto px-5 py-5 sm:px-6">
          {isPostLoading && !post ? (
            <p className="text-xs font-light text-sub" role="status">
              Loading post…
            </p>
          ) : post ? (
            <div className="space-y-6">
              {/* Post body */}
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-main">{post.author.displayName}</p>
                  <time className="text-[11px] text-sub" dateTime={post.createdAt} suppressHydrationWarning>
                    {formatDate(post.createdAt)}
                  </time>
                </div>
                {post.title ? (
                  <h3 className="mt-4 text-xl font-semibold leading-8 text-main">{post.title}</h3>
                ) : null}
                <p className="mt-3 whitespace-pre-wrap text-sm font-light leading-7 text-main/75">
                  {post.body}
                </p>
              </div>

              {/* Poll */}
              {post.pollOptions && post.pollOptions.length > 0 ? (
                <PollBlock post={post} />
              ) : null}

              {/* Images */}
              {post.imageUrls.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {post.imageUrls.map((imageUrl, index) => (
                    <div
                      key={`${post.id}-${imageUrl}-${index}`}
                      className="overflow-hidden rounded border border-white/[0.06] bg-white/[0.03]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl}
                        alt=""
                        className="h-full max-h-72 w-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 border-y border-white/[0.05] py-3">
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="rounded bg-brand-primary/80 px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
                >
                  Share
                </button>
                {post.isOwnPost ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsEditing((v) => !v)}
                      aria-label={isEditing ? "Cancel edit" : "Edit post"}
                      className="grid h-7 w-7 place-items-center rounded bg-brand-primary/80 text-white transition hover:bg-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    >
                      {isEditing ? (
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5" aria-hidden="true">
                          <path d="M2 2l12 12M14 2L2 14" strokeLinecap="round" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5" aria-hidden="true">
                          <path d="M11 2l3 3-8 8H3v-3l8-8Z" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete post"
                      onClick={() => void handleDelete()}
                      className="grid h-7 w-7 place-items-center rounded bg-clay/80 text-white transition hover:bg-clay focus:outline-none focus:ring-1 focus:ring-clay/40"
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5" aria-hidden="true">
                        <path d="M2 4h12M5 4V2h6v2M6 7v5M10 7v5M3 4l1 9h8l1-9" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </>
                ) : null}
              </div>

              {/* Edit form */}
              {isEditing ? (
                <form
                  onSubmit={handleEditSubmit}
                  className="space-y-3 rounded border border-white/[0.06] bg-surface-raised p-4"
                >
                  <label className="block">
                    <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-sub">
                      Title
                    </span>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value.slice(0, 140))}
                      className="mt-2 min-h-10 w-full rounded border border-white/[0.06] bg-surface px-3 text-sm font-light text-main outline-none transition focus:border-brand-primary/30 focus:ring-1 focus:ring-brand-primary/25"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-sub">
                      Body
                    </span>
                    <textarea
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value.slice(0, 5000))}
                      rows={5}
                      className="mt-2 w-full resize-none rounded border border-white/[0.06] bg-surface px-3 py-2 text-sm font-light leading-6 text-main outline-none transition focus:border-brand-primary/30 focus:ring-1 focus:ring-brand-primary/25"
                    />
                  </label>
                  <label className="inline-flex min-h-9 items-center gap-2 rounded border border-white/[0.06] px-3 text-[10px] font-semibold tracking-[0.14em] uppercase text-sub">
                    <span>Type</span>
                    <select
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as FeedPostType)}
                      className="bg-transparent text-main outline-none"
                    >
                      {postTypeOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="submit"
                    disabled={!editBody.trim()}
                    className="rounded bg-brand-primary px-5 py-2 text-[11px] font-semibold tracking-[0.14em] uppercase text-app-bg transition hover:bg-brand-primary/80 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-1 focus:ring-brand-primary"
                  >
                    Save changes
                  </button>
                </form>
              ) : null}

              {/* Report form */}
              {!post.isOwnPost ? (
                <form
                  onSubmit={handleReportSubmit}
                  className="space-y-3 rounded border border-white/[0.05] bg-surface-raised p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <label className="min-w-0 flex-1">
                      <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-sub">
                        Report reason
                      </span>
                      <select
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value as ReportReason)}
                        className="mt-2 min-h-10 w-full rounded border border-white/[0.06] bg-surface px-3 text-sm font-light text-main outline-none transition focus:border-brand-primary/30"
                      >
                        {reportOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      className="self-end rounded border border-white/[0.08] px-4 py-2.5 text-[11px] font-semibold tracking-[0.1em] uppercase text-sub transition hover:border-white/20 hover:text-main focus:outline-none focus:ring-1 focus:ring-brand-primary"
                    >
                      Report
                    </button>
                  </div>
                  <input
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value.slice(0, 500))}
                    placeholder="Optional details"
                    className="min-h-10 w-full rounded border border-white/[0.05] bg-surface px-3 text-sm font-light text-main outline-none transition placeholder:text-sub/40 focus:border-brand-primary/30"
                  />
                </form>
              ) : null}

              {statusMessage ? (
                <p className="text-xs font-semibold text-brand-primary" role="status">
                  {statusMessage}
                </p>
              ) : null}

              {/* Comments */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-main">Comments</h3>
                  {isCommentsLoading ? (
                    <span className="text-[10px] tracking-[0.1em] uppercase text-sub">
                      Loading
                    </span>
                  ) : null}
                </div>
                <CommentList comments={comments} />
                <form onSubmit={handleCommentSubmit} className="flex gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Add comment</span>
                    <input
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value.slice(0, 2000))}
                      placeholder="Add a comment"
                      className="min-h-11 w-full rounded border border-white/[0.06] bg-surface-raised px-4 text-sm font-light text-main outline-none transition placeholder:text-sub/50 focus:border-brand-primary/30 focus:ring-1 focus:ring-brand-primary/25"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={!commentBody.trim()}
                    className="min-h-11 rounded bg-brand-primary px-4 text-[11px] font-semibold text-white transition hover:bg-brand-primary/80 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus:ring-1 focus:ring-brand-primary"
                  >
                    Comment
                  </button>
                </form>
              </section>
            </div>
          ) : (
            <p className="text-xs font-light text-sub">Post was not found.</p>
          )}

          {error ? (
            <p className="mt-4 text-xs text-red-400" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
