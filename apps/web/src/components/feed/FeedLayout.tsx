"use client";

import { useEffect, useRef } from "react";

import { useAuthStore, useFeedStore, type FeedItem, type FeedPostType } from "@padosan/client";

import { OtpLoginPanel } from "../auth/OtpLoginPanel";
import { NeighborhoodPicker } from "../neighborhood/NeighborhoodPicker";
import { PostCard, PostCardSkeleton } from "./PostCard";

type FeedLayoutProps = {
  className?: string;
  embedded?: boolean;
  initialLimit?: number;
  searchQuery?: string;
  showFilters?: boolean;
  onChooseNeighborhood?: () => void;
  onDeletePost?: (post: FeedItem) => void;
  onEditPost?: (post: FeedItem) => void;
  onOpenPost?: (post: FeedItem) => void;
  onStartPost?: () => void;
};

type EmptyStateVariant = "chai" | "quiet-street" | "mohalla-map";

const filters: Array<{ label: string; type: FeedPostType | null; comingSoon?: boolean }> = [
  { label: "All buzz", type: null },
  { label: "Heads up", type: "ALERT" },
  { label: "Events", type: "EVENT", comingSoon: true },
  { label: "Neighbor picks", type: "RECOMMENDATION", comingSoon: true },
  { label: "Bazaar", type: "MARKETPLACE", comingSoon: true },
];

function FeedFilterBar({
  activeType,
  disabled,
  onFilterChange,
}: {
  activeType: FeedPostType | null;
  disabled: boolean;
  onFilterChange: (type: FeedPostType | null) => void;
}) {
  return (
    <nav className="-mx-1 overflow-x-auto px-1" aria-label="Feed filters">
      <div className="flex w-max gap-1.5 pb-1">
        {filters.map((filter) => {
          const isActive = filter.type === activeType;
          return (
            <button
              key={filter.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => onFilterChange(filter.type)}
              disabled={disabled}
              className={`inline-flex min-h-9 shrink-0 items-center rounded px-4 text-[11px] font-semibold tracking-[0.12em] transition duration-200 focus:outline-none focus:ring-2 focus:ring-brand-primary/30 disabled:cursor-not-allowed disabled:opacity-40 ${
                isActive
                  ? "border border-brand-primary/30 bg-brand-primary/[0.09] text-brand-primary"
                  : "border border-main/[0.08] text-sub hover:border-main/20 hover:text-main"
              }`}
            >
              {filter.label}
              {filter.comingSoon ? (
                <span className="ml-1.5 rounded px-1 py-0.5 text-[9px] font-semibold tracking-[0.06em] bg-main/[0.06] text-sub">
                  soon
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function CommunityIllustration({ variant }: { variant: EmptyStateVariant }) {
  const colors = {
    chai: { ring: "border-accent-warm/20 bg-accent-warm/[0.06]", stroke: "stroke-accent-warm" },
    "quiet-street": {
      ring: "border-brand-primary/20 bg-brand-primary/[0.06]",
      stroke: "stroke-brand-primary",
    },
    "mohalla-map": {
      ring: "border-main/[0.08] bg-main/[0.03]",
      stroke: "stroke-brand-primary",
    },
  }[variant];

  return (
    <div
      aria-hidden="true"
      className={`mx-auto mb-6 grid h-20 w-20 rotate-[-1deg] place-items-center rounded-lg border ${colors.ring}`}
    >
      <svg className={`h-14 w-14 ${colors.stroke}`} viewBox="0 0 64 64" fill="none">
        {variant === "chai" ? (
          <>
            <path d="M22 22h22l-3 26H25l-3-26Z" strokeWidth="2" strokeLinejoin="round" />
            <path d="M25 28h16" strokeWidth="2" strokeLinecap="round" />
            <path d="M44 28h4c4 0 6 2 6 5s-2 5-7 5h-2" strokeWidth="2" />
            <path d="M27 16c0-3 4-3 4-6" strokeWidth="2" strokeLinecap="round" />
            <path d="M36 16c0-3 4-3 4-6" strokeWidth="2" strokeLinecap="round" />
            <path d="M20 52h26" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : null}
        {variant === "quiet-street" ? (
          <>
            <path d="M10 49c7-5 15-7 22-7s15 2 22 7" strokeWidth="2" strokeLinecap="round" />
            <path d="M15 38V24l9-7 9 7v14" strokeWidth="2" strokeLinejoin="round" />
            <path d="M36 38V27l7-6 7 6v11" strokeWidth="2" strokeLinejoin="round" />
            <path d="M24 38v-8h5v8" strokeWidth="2" strokeLinejoin="round" />
            <path d="M8 20h10M46 16h10" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : null}
        {variant === "mohalla-map" ? (
          <>
            <path d="M17 17l12-5 17 5 10-4v34l-11 5-17-5-11 5V17Z" strokeWidth="2" />
            <path d="M29 12v35M45 17v35" strokeWidth="2" />
            <path d="M35 29c0-5 4-9 9-9s9 4 9 9c0 6-9 15-9 15s-9-9-9-15Z" strokeWidth="2" />
            <path d="M44 30h.1" strokeWidth="3.5" strokeLinecap="round" />
          </>
        ) : null}
      </svg>
    </div>
  );
}

function EmptyState({
  actionLabel,
  body,
  onAction,
  title,
  variant,
}: {
  actionLabel?: string;
  body: string;
  onAction?: () => void;
  title: string;
  variant: EmptyStateVariant;
}) {
  return (
    <article className="padosan-rise-in rounded-lg border border-main/[0.07] bg-surface warm-shadow px-8 py-12 text-center sm:px-12">
      <CommunityIllustration variant={variant} />
      <h2 className="text-base font-semibold text-main">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-xs font-light leading-6 text-sub">{body}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-8 inline-flex min-h-10 items-center justify-center rounded border border-brand-primary/25 bg-brand-primary/[0.08] px-6 text-[11px] font-semibold tracking-[0.14em] text-brand-primary transition hover:bg-brand-primary/[0.14] hover:border-brand-primary/40 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
        >
          {actionLabel}
        </button>
      ) : null}
    </article>
  );
}

export function FeedLayout({
  className = "",
  embedded = false,
  initialLimit = 15,
  onChooseNeighborhood,
  onDeletePost,
  onEditPost,
  onOpenPost,
  onStartPost,
  searchQuery = "",
  showFilters = true,
}: FeedLayoutProps) {
  const authStatus = useAuthStore((state) => state.status);
  const authUser = useAuthStore((state) => state.user);
  const hydrateAuth = useAuthStore((state) => state.hydrate);

  const items = useFeedStore((state) => state.items);
  const activeType = useFeedStore((state) => state.activeType);
  const pageInfo = useFeedStore((state) => state.pageInfo);
  const isInitialLoading = useFeedStore((state) => state.isInitialLoading);
  const isRefreshing = useFeedStore((state) => state.isRefreshing);
  const isLoadingMore = useFeedStore((state) => state.isLoadingMore);
  const error = useFeedStore((state) => state.error);
  const fetchFirstPage = useFeedStore((state) => state.fetchFirstPage);
  const refresh = useFeedStore((state) => state.refresh);
  const fetchNextPage = useFeedStore((state) => state.fetchNextPage);

  const requestedInitialFeed = useRef(false);
  const isAuthenticated = authStatus === "authenticated";
  const hasNeighborhood = Boolean(authUser?.neighborhoodId);
  const isAuthChecking = authStatus === "idle" || authStatus === "hydrating";
  const showInitialSkeleton = isInitialLoading || isAuthChecking;
  const showEmptyState = !showInitialSkeleton && !error && items.length === 0;
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const visibleItems = normalizedSearchQuery
    ? items.filter((item) => {
        const text = [item.title, item.bodyPreview, item.type, item.author.displayName]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return text.includes(normalizedSearchQuery);
      })
    : items;
  const showSearchMiss =
    Boolean(normalizedSearchQuery) &&
    !showInitialSkeleton &&
    !error &&
    items.length > 0 &&
    visibleItems.length === 0;

  useEffect(() => {
    if (authStatus === "idle") void hydrateAuth();
  }, [authStatus, hydrateAuth]);

  useEffect(() => {
    if (!isAuthenticated || !hasNeighborhood) {
      requestedInitialFeed.current = false;
      return;
    }
    if (requestedInitialFeed.current) return;
    requestedInitialFeed.current = true;
    void fetchFirstPage({ limit: initialLimit });
  }, [fetchFirstPage, hasNeighborhood, initialLimit, isAuthenticated]);

  const handleFilterChange = (type: FeedPostType | null) => {
    if (type === activeType) return;
    requestedInitialFeed.current = true;
    void fetchFirstPage({ type, limit: initialLimit });
  };

  const handleRetry = () => {
    requestedInitialFeed.current = true;
    void fetchFirstPage({ type: activeType, limit: initialLimit });
  };

  const handleNeighborhoodCheck = () => {
    if (onChooseNeighborhood) {
      onChooseNeighborhood();
      return;
    }
    void hydrateAuth();
  };

  const handleEmptyFeedAction = () => {
    if (onStartPost) {
      onStartPost();
      return;
    }
    void refresh();
  };

  const shellClassName = embedded
    ? "bg-transparent px-0 py-0"
    : "min-h-dvh bg-app-bg px-3 py-4 sm:px-6 sm:py-6";
  const contentClassName = embedded ? "w-full" : "mx-auto w-full max-w-3xl";

  return (
    <section className={`${shellClassName} ${className}`}>
      <div className={contentClassName}>
        {!embedded ? (
          <header className="sticky top-20 z-20 rounded-lg glass px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold tracking-[0.28em] uppercase text-brand-primary">
                  Padosan
                </p>
                <h1 className="font-serif mt-1.5 truncate text-2xl font-normal leading-8 text-main">
                  What's buzzing nearby
                </h1>
                <p className="mt-1 text-xs font-light leading-5 text-sub">
                  {hasNeighborhood
                    ? "Fresh chatter from your verified mohalla"
                    : "A quick phone check, then the galli opens up"}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {onStartPost ? (
                  <button
                    type="button"
                    onClick={onStartPost}
                    className="inline-flex min-h-10 items-center rounded bg-brand-primary px-5 text-[11px] font-semibold tracking-[0.14em] text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 shadow-[0_4px_12px_rgba(181,90,42,0.22)]"
                  >
                    New post
                  </button>
                ) : null}
                {/* Nielsen #1: status button text updates to show system state */}
                <button
                  type="button"
                  onClick={() => void refresh()}
                  disabled={
                    !isAuthenticated || !hasNeighborhood || isRefreshing || isInitialLoading
                  }
                  className="inline-flex min-h-10 items-center rounded border border-main/[0.10] px-5 text-[11px] font-semibold tracking-[0.14em] text-main transition hover:border-brand-primary/30 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isRefreshing ? "Loading…" : "Catch up"}
                </button>
              </div>
            </div>

            {showFilters ? (
              <div className="mt-4">
                <FeedFilterBar
                  activeType={activeType}
                  disabled={!isAuthenticated || !hasNeighborhood || isInitialLoading}
                  onFilterChange={handleFilterChange}
                />
              </div>
            ) : null}
          </header>
        ) : showFilters ? (
          <FeedFilterBar
            activeType={activeType}
            disabled={!isAuthenticated || !hasNeighborhood || isInitialLoading}
            onFilterChange={handleFilterChange}
          />
        ) : null}

        <div
          className={embedded ? "pt-2" : "pt-5 sm:pt-6"}
          aria-live="polite"
          aria-busy={showInitialSkeleton || isLoadingMore}
        >
          {/* Nielsen #1: clear, human loading status */}
          {showInitialSkeleton ? (
            <div
              className="space-y-3"
              role="status"
              aria-label="Seeing what's buzzing in the neighborhood"
            >
              <p className="px-1 text-xs font-light text-sub">
                Seeing what's buzzing in the neighborhood…
              </p>
              {Array.from({ length: 5 }).map((_, i) => (
                <PostCardSkeleton key={i} />
              ))}
            </div>
          ) : !isAuthenticated ? (
            <div className="padosan-rise-in">
              <OtpLoginPanel />
            </div>
          ) : !hasNeighborhood ? (
            onChooseNeighborhood ? (
              <EmptyState
                actionLabel="Choose my mohalla"
                body="We only show posts from your verified neighborhood, so the feed stays close to home."
                onAction={handleNeighborhoodCheck}
                title="Which mohalla is home?"
                variant="mohalla-map"
              />
            ) : (
              <NeighborhoodPicker />
            )
          ) : error ? (
            /* Nielsen #9: friendly error + one-click recovery */
            <EmptyState
              actionLabel="Give it another try"
              body={error || "Something got stuck on the way. A quick retry usually sorts it."}
              onAction={handleRetry}
              title="The feed took a chai break"
              variant="chai"
            />
          ) : showSearchMiss ? (
            <EmptyState
              actionLabel={pageInfo.hasNextPage ? "Load more posts" : undefined}
              body="No loaded posts match that search. Try another phrase or bring in more posts from the neighborhood feed."
              onAction={pageInfo.hasNextPage ? () => void fetchNextPage() : undefined}
              title="No matches here"
              variant="quiet-street"
            />
          ) : showEmptyState ? (
            <EmptyState
              actionLabel={onStartPost ? "Start the first charcha" : "Check the lane again"}
              body="Be the first to share a recommendation, a heads up, or something useful from around the corner."
              onAction={handleEmptyFeedAction}
              title="It's quiet in the galli today"
              variant="quiet-street"
            />
          ) : (
            <div className="space-y-3">
              {visibleItems.map((post) => (
                <PostCard
                  key={post.id}
                  onDelete={onDeletePost}
                  onEdit={onEditPost}
                  onOpen={onOpenPost}
                  post={post}
                />
              ))}

              {isLoadingMore ? (
                <div
                  className="space-y-3"
                  role="status"
                  aria-label="Looking down the lane for more posts"
                >
                  <p className="px-1 text-xs font-light text-sub">
                    Looking down the lane for more updates…
                  </p>
                  {Array.from({ length: 2 }).map((_, i) => (
                    <PostCardSkeleton key={i} />
                  ))}
                </div>
              ) : null}

              {pageInfo.hasNextPage ? (
                <div className="pb-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void fetchNextPage()}
                    disabled={isLoadingMore}
                    className="min-h-12 w-full rounded-lg border border-main/[0.08] bg-surface text-[11px] font-semibold tracking-[0.12em] uppercase text-sub transition hover:border-main/20 hover:text-main disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
                  >
                    {isLoadingMore ? "Finding a few more stories…" : "Show me more"}
                  </button>
                </div>
              ) : (
                <p className="pb-3 pt-2 text-center text-[11px] font-light tracking-[0.08em] text-sub">
                  You're all caught up. Time for chai.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
