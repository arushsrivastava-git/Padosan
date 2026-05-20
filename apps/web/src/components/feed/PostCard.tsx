import { useFeedStore, type FeedItem } from "@padosan/client";

type PostCardProps = {
  post: FeedItem;
  onDelete?: (post: FeedItem) => void;
  onEdit?: (post: FeedItem) => void;
  onOpen?: (post: FeedItem) => void;
};

const typeMap: Record<
  FeedItem["type"],
  { label: string; leftBorder: string; labelColor: string }
> = {
  GENERAL: {
    label: "Galli update",
    leftBorder: "border-l-main/[0.12]",
    labelColor: "text-sub",
  },
  ALERT: {
    label: "Heads up",
    leftBorder: "border-l-accent-warm",
    labelColor: "text-accent-warm",
  },
  RECOMMENDATION: {
    label: "Neighbor pick",
    leftBorder: "border-l-brand-primary",
    labelColor: "text-brand-primary",
  },
  MARKETPLACE: {
    label: "Bazaar",
    leftBorder: "border-l-accent-warm",
    labelColor: "text-accent-warm",
  },
  EVENT: {
    label: "Happening",
    leftBorder: "border-l-brand-primary",
    labelColor: "text-brand-primary",
  },
  POLL: {
    label: "Quick poll",
    leftBorder: "border-l-brand-primary",
    labelColor: "text-brand-primary",
  },
};

const skeletonBlock = "padosan-shimmer rounded-lg";

function formatCompactTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";

  const divisions: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["minute", 60],
    ["hour", 60],
    ["day", 24],
    ["week", 7],
  ];

  let duration = seconds;
  let unit: Intl.RelativeTimeFormatUnit = "second";
  for (const [nextUnit, amount] of divisions) {
    duration /= amount;
    unit = nextUnit;
    if (Math.abs(duration) < amount) break;
  }

  return new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" }).format(
    Math.round(duration),
    unit,
  );
}

function commentCopy(count: number) {
  if (count === 0) return "No replies yet. Break the ice.";
  if (count === 1) return "1 neighbor joined in";
  return `${count} neighbors joined in`;
}

function PollBlock({ post }: { post: FeedItem }) {
  const votePoll = useFeedStore((state) => state.votePoll);
  const options = post.pollOptions ?? [];
  const totalVotes = options.reduce((n, o) => n + o.voteCount, 0);
  const hasVoted = options.some((o) => o.hasVoted);

  return (
    <div className="mt-4 space-y-2">
      {options.map((opt) => {
        const pct = totalVotes > 0 ? Math.round((opt.voteCount / totalVotes) * 100) : 0;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={(e) => { e.stopPropagation(); void votePoll(post.id, opt.id); }}
            className={`relative w-full overflow-hidden rounded border px-3 py-2 text-left text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-primary/30 ${
              opt.hasVoted
                ? "border-brand-primary/40 text-brand-primary"
                : "border-main/[0.10] text-main hover:border-brand-primary/30"
            }`}
          >
            {hasVoted ? (
              <span
                className={`absolute inset-y-0 left-0 transition-all ${opt.hasVoted ? "bg-brand-primary/[0.12]" : "bg-main/[0.04]"}`}
                style={{ width: `${pct}%` }}
              />
            ) : null}
            <span className="relative flex items-center justify-between gap-2">
              <span>{opt.text}</span>
              {hasVoted ? <span className="shrink-0 text-[10px] font-normal text-sub">{pct}%</span> : null}
            </span>
          </button>
        );
      })}
      <p className="text-[10px] font-light text-sub">
        {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
      </p>
    </div>
  );
}

export function PostCard({ onDelete, onEdit, onOpen, post }: PostCardProps) {
  const relativeTime = formatCompactTime(post.createdAt);
  const displayName = post.author.displayName || "A neighbor nearby";
  const hasImages = post.imageUrls.length > 0;
  const { label, leftBorder, labelColor } = typeMap[post.type];

  return (
    <article
      aria-busy={post.isOptimistic ? "true" : undefined}
      aria-label={`${label} by ${displayName}`}
      className={`group padosan-rise-in border border-main/[0.07] border-l-[3px] ${leftBorder} rounded-lg bg-surface warm-shadow transition duration-300 ease-out hover:bg-surface-raised hover:-translate-y-px ${
        post.isOptimistic ? "opacity-60" : ""
      }`}
    >
      {/* Alert banner — Nielsen #1: immediate visibility of status */}
      {post.type === "ALERT" ? (
        <div className="flex items-center gap-2.5 border-b border-accent-warm/[0.14] bg-accent-warm/[0.07] rounded-t-lg px-5 py-2.5">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent-warm" />
          <span className="text-[10px] font-semibold tracking-[0.26em] uppercase text-accent-warm">
            Urgent update
          </span>
        </div>
      ) : null}

      <div className="p-5 sm:p-6">

        {/* Header row */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {/* Avatar */}
            <div
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-main/[0.10] bg-main/[0.04] text-xs font-semibold text-main"
            >
              {post.author.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={post.author.avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : (
                displayName.slice(0, 1).toUpperCase()
              )}
            </div>

            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-main">{displayName}</h2>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-sub">
                {relativeTime ? (
                  <time
                    dateTime={post.createdAt}
                    title={new Date(post.createdAt).toLocaleString("en-IN")}
                    suppressHydrationWarning
                  >
                    {relativeTime}
                  </time>
                ) : null}
                {/* Nielsen #1: status visibility — optimistic post indicator */}
                {post.isOptimistic ? (
                  <span aria-live="polite" className="text-brand-primary">
                    Posting…
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Type label — all-caps tracked text, no chip */}
          {post.type !== "ALERT" ? (
            <span
              className={`shrink-0 text-[10px] font-semibold tracking-[0.2em] uppercase ${labelColor}`}
            >
              {label}
            </span>
          ) : null}
        </div>

        {/* Content */}
        {post.title ? (
          <h3 className="mt-5 text-base font-semibold leading-6 text-main">{post.title}</h3>
        ) : null}

        <p
          className={`${post.title ? "mt-2" : "mt-5"} text-xl leading-9 text-main/85`}
        >
          {post.bodyPreview}
        </p>

        {/* Poll */}
        {post.pollOptions && post.pollOptions.length > 0 ? (
          <PollBlock post={post} />
        ) : null}

        {/* Images */}
        {hasImages ? (
          <div
            className="mt-5 grid auto-rows-[72px] grid-cols-4 gap-1.5 sm:auto-rows-[88px]"
            aria-label={`${post.imageUrls.length} image${post.imageUrls.length === 1 ? "" : "s"}`}
          >
            {post.imageUrls.map((imageUrl, index) => {
              const isLead = index === 0 && post.imageUrls.length > 1;
              return (
                <div
                  key={`${post.id}-${imageUrl}-${index}`}
                  className={`overflow-hidden rounded border border-main/[0.06] bg-main/[0.03] ${
                    isLead ? "col-span-2 row-span-2" : "col-span-1 row-span-1"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl}
                    alt=""
                    className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.02]"
                    loading="lazy"
                  />
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Footer */}
        <div className="mt-5 flex min-h-10 items-center justify-between gap-3 border-t border-main/[0.06] pt-4">
          <span className="text-[11px] font-light text-sub">
            {commentCopy(post.commentCount)}
          </span>

          <div className="flex items-center gap-2">
            {/* Edit — progressive disclosure, revealed on hover */}
            {post.isOwnPost && onEdit ? (
              <button
                type="button"
                aria-label="Edit post"
                onClick={() => onEdit(post)}
                className="grid h-7 w-7 place-items-center rounded bg-brand-primary/80 text-white opacity-0 transition hover:bg-brand-primary group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M11 2l3 3-8 8H3v-3l8-8Z" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}

            {/* Delete — Nielsen #5: destructive action styled to signal caution */}
            {post.isOwnPost && onDelete ? (
              <button
                type="button"
                aria-label="Delete post"
                onClick={() => onDelete(post)}
                className="grid h-7 w-7 place-items-center rounded bg-clay/80 text-white opacity-0 transition hover:bg-clay group-hover:opacity-100 focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-clay/30"
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M2 4h12M5 4V2h6v2M6 7v5M10 7v5M3 4l1 9h8l1-9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : null}

            {/* Open */}
            <button
              type="button"
              onClick={() => onOpen?.(post)}
              className="inline-flex items-center gap-2 rounded bg-brand-primary/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
            >
              Join charcha
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** Skeleton mirrors the final card geometry so loading stays visually stable. */
export function PostCardSkeleton() {
  return (
    <article
      className="rounded-lg border border-main/[0.06] border-l-[3px] border-l-main/[0.10] bg-surface p-5 sm:p-6"
      aria-hidden="true"
    >
      <div className="flex items-start gap-3">
        <div className={`${skeletonBlock} h-9 w-9 rounded-full`} />
        <div className="min-w-0 flex-1">
          <div className={`${skeletonBlock} h-3.5 w-28`} />
          <div className={`${skeletonBlock} mt-2 h-2.5 w-20`} />
        </div>
        <div className={`${skeletonBlock} h-2.5 w-20`} />
      </div>
      <div className={`${skeletonBlock} mt-6 h-4 w-8/12`} />
      <div className="mt-4 space-y-2.5">
        <div className={`${skeletonBlock} h-3 w-full`} />
        <div className={`${skeletonBlock} h-3 w-11/12`} />
        <div className={`${skeletonBlock} h-3 w-7/12`} />
      </div>
      <div className={`${skeletonBlock} mt-6 h-10 w-full`} />
    </article>
  );
}
