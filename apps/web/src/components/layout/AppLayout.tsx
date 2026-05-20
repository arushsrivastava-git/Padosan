"use client";

import {
  type FormEvent,
  type RefObject,
  type SVGProps,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuthStore, useFeedStore, type FeedItem, type FeedPostType } from "@padosan/client";

import { FeedLayout } from "../feed/FeedLayout";
import { PostDetailPanel } from "../feed/PostDetailPanel";
import { ProfileMenu } from "./ProfileMenu";

type IconName =
  | "alert"
  | "bell"
  | "calendar"
  | "home"
  | "map-pin"
  | "plus"
  | "search"
  | "shield"
  | "spark"
  | "store";

type FilterTarget = FeedPostType | null;

const filterNavItems: Array<{ icon: IconName; label: string; type: FilterTarget; comingSoon?: boolean }> = [
  { icon: "home", label: "Home", type: null },
  { icon: "alert", label: "Urgent alerts", type: "ALERT" },
  { icon: "calendar", label: "Events", type: "EVENT", comingSoon: true },
  { icon: "spark", label: "Recommendations", type: "RECOMMENDATION", comingSoon: true },
  { icon: "store", label: "Bazaar", type: "MARKETPLACE", comingSoon: true },
];

const mobileNavItems: Array<{ icon: IconName; label: string; type: FilterTarget }> = [
  { icon: "home", label: "Home", type: null },
  { icon: "alert", label: "Alerts", type: "ALERT" },
  { icon: "store", label: "Bazaar", type: "MARKETPLACE" },
];

const postTypeOptions: Array<{ label: string; value: FeedPostType; comingSoon?: boolean }> = [
  { label: "General", value: "GENERAL" },
  { label: "Urgent alert", value: "ALERT" },
  { label: "Event", value: "EVENT", comingSoon: true },
  { label: "Recommendation", value: "RECOMMENDATION", comingSoon: true },
  { label: "Poll", value: "POLL" },
];

function displayUserLabel(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1 $2*****$3");
}

function userInitial(displayName: string) {
  return displayName.trim().slice(0, 1).toUpperCase() || "M";
}

function summarizePost(post: FeedItem) {
  return post.title ?? post.bodyPreview;
}

function formatPostDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(date);
}

function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" {...props}>
      {name === "home" ? (
        <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-8.5Z" />
      ) : null}
      {name === "alert" ? (
        <>
          <path d="M12 3 2.8 20h18.4L12 3Z" strokeLinejoin="round" />
          <path d="M12 9v5M12 17h.01" strokeLinecap="round" />
        </>
      ) : null}
      {name === "bell" ? (
        <>
          <path d="M18 9a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
          <path d="M10 21h4" strokeLinecap="round" />
        </>
      ) : null}
      {name === "calendar" ? (
        <>
          <path d="M5 5h14v15H5V5Z" />
          <path d="M8 3v4M16 3v4M5 10h14" strokeLinecap="round" />
        </>
      ) : null}
      {name === "map-pin" ? (
        <>
          <path d="M12 21s7-5.3 7-12a7 7 0 1 0-14 0c0 6.7 7 12 7 12Z" />
          <circle cx="12" cy="9" r="2.5" />
        </>
      ) : null}
      {name === "plus" ? <path d="M12 5v14M5 12h14" strokeLinecap="round" /> : null}
      {name === "search" ? (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" strokeLinecap="round" />
        </>
      ) : null}
      {name === "shield" ? (
        <path d="M12 3 19 6v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z" strokeLinejoin="round" />
      ) : null}
      {name === "spark" ? (
        <path d="M12 3 9.5 9.5 3 12l6.5 2.5L12 21l2.5-6.5L21 12l-6.5-2.5L12 3Z" />
      ) : null}
      {name === "store" ? (
        <>
          <path d="M4 10h16l-1-5H5l-1 5Z" strokeLinejoin="round" />
          <path d="M6 10v10h12V10M9 20v-5h6v5" />
        </>
      ) : null}
    </svg>
  );
}

function selectFeedFilter(type: FilterTarget) {
  void useFeedStore.getState().fetchFirstPage({ type });
}

function TopNavigation({
  activeType,
  avatarUrl,
  canUseFeedControls,
  displayName,
  onLogout,
  onSearchChange,
  searchQuery,
}: {
  activeType: FilterTarget;
  avatarUrl?: string | null;
  canUseFeedControls: boolean;
  displayName: string;
  onLogout: () => void;
  onSearchChange: (value: string) => void;
  searchQuery: string;
}) {
  return (
    <header className="fixed inset-x-0 top-0 z-40 glass border-t-0 border-x-0 border-b border-main/[0.07]">
      <div className="mx-auto grid min-h-16 w-full max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-4 px-4 sm:px-6 lg:px-8">
        {/* Wordmark */}
        <a href="#feed" className="flex shrink-0 items-center gap-4" aria-label="Padosan home">
          <span aria-hidden="true" className="block h-px w-8 bg-brand-primary" />
          <span className="hidden text-[11px] font-semibold tracking-[0.24em] uppercase text-main sm:inline">
            Padosan
          </span>
        </a>

        {/* Search — Nielsen #7: power-user shortcut visible but unobtrusive */}
        <label className="mx-auto hidden min-h-10 w-full max-w-xl items-center gap-3 rounded border border-main/[0.08] bg-main/[0.025] px-4 text-sub transition focus-within:border-brand-primary/30 focus-within:bg-main/[0.04] md:flex">
          <Icon name="search" className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Search loaded posts</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search posts, neighbors, events"
            className="w-full bg-transparent text-sm font-light text-main outline-none placeholder:text-sub/50"
          />
        </label>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => selectFeedFilter("ALERT")}
            disabled={!canUseFeedControls}
            aria-label="Show alerts"
            className={`hidden h-10 w-10 place-items-center rounded border transition sm:grid ${
              activeType === "ALERT"
                ? "border-accent-warm/40 bg-accent-warm/[0.08] text-accent-warm"
                : "border-main/[0.08] text-sub hover:border-accent-warm/30 hover:text-accent-warm"
            } disabled:cursor-not-allowed disabled:opacity-40`}
          >
            <Icon name="bell" className="h-4 w-4" aria-hidden="true" />
          </button>

          {/* Help anchor — Nielsen #10: always accessible, never intrusive */}
          <a
            href="#"
            aria-label="Help — keyboard shortcuts and tips"
            title="Search: focus the search bar · Compose: click 'Post' in the sidebar"
            className="hidden h-10 w-10 place-items-center rounded border border-main/[0.08] text-sub transition hover:border-main/20 hover:text-main sm:grid focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          >
            <span className="text-[13px] font-semibold" aria-hidden="true">?</span>
          </a>

          <ProfileMenu avatarUrl={avatarUrl} displayName={displayName} onLogout={onLogout} />
        </div>
      </div>
    </header>
  );
}

function LeftSidebar({
  activeType,
  canUseFeedControls,
  displayName,
  neighborhoodLabel,
}: {
  activeType: FilterTarget;
  canUseFeedControls: boolean;
  displayName: string;
  neighborhoodLabel: string;
}) {
  return (
    <aside className="hidden w-52 shrink-0 md:block">
      <div className="sticky top-24 space-y-1">
        {/* User card */}
        <div className="px-3 py-5 mb-1">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-primary/20 bg-brand-primary/[0.08] text-xs font-semibold text-brand-primary">
              {userInitial(displayName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-main">{displayName}</p>
              <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-sub">
                <Icon name="map-pin" className="h-3 w-3 shrink-0 text-brand-primary" />
                <span className="truncate">{neighborhoodLabel}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Nav items */}
        <nav className="mt-2 space-y-0.5" aria-label="Feed navigation">
          {filterNavItems.map((item) => {
            const isActive = item.type === activeType;
            const isAlert = item.type === "ALERT";
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => selectFeedFilter(item.type)}
                disabled={!canUseFeedControls}
                aria-pressed={isActive}
                className={`flex min-h-10 w-full items-center gap-3 rounded px-3 text-left text-xs font-semibold tracking-[0.06em] transition ${
                  isActive
                    ? "bg-brand-primary/[0.09] text-brand-primary"
                    : isAlert
                      ? "text-accent-warm hover:bg-accent-warm/[0.07]"
                      : "text-sub hover:bg-main/[0.04] hover:text-main"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <Icon
                  name={item.icon}
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-brand-primary" : isAlert ? "text-accent-warm" : "text-sub"
                  }`}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.comingSoon ? (
                  <span className="rounded px-1 py-0.5 text-[9px] font-semibold tracking-[0.06em] bg-main/[0.06] text-sub">
                    soon
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}

function CreatePostPrompt({
  composerInputRef,
  displayName,
  neighborhoodLabel,
}: {
  composerInputRef: RefObject<HTMLTextAreaElement | null>;
  displayName: string;
  neighborhoodLabel: string;
}) {
  const createPost = useFeedStore((state) => state.createPost);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<FeedPostType>("GENERAL");
  const [anonymous, setAnonymous] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isPoll = type === "POLL";
  const validPollOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
  const canSubmit =
    body.trim().length > 0 &&
    !isSubmitting &&
    (!isPoll || validPollOptions.length >= 2);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await createPost({
        title: title.trim() || null,
        body: body.trim(),
        type,
        anonymous,
        ...(isPoll ? { pollOptions: validPollOptions } : {}),
      });
      setTitle("");
      setBody("");
      setType("GENERAL");
      setAnonymous(false);
      setPollOptions(["", ""]);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not publish post.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-main/[0.07] bg-surface warm-shadow p-5"
    >
      <div className="flex gap-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-primary/20 bg-brand-primary/[0.08] text-xs font-semibold text-brand-primary">
          {userInitial(displayName)}
        </div>
        <div className="min-w-0 flex-1">
          <label className="block">
            <span className="sr-only">Optional post title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 140))}
              placeholder="Optional title"
              className="min-h-9 w-full rounded border border-main/[0.06] bg-transparent px-4 text-sm font-light text-main outline-none transition placeholder:text-sub/40 focus:border-main/20"
            />
          </label>
          <label className="mt-2.5 block">
            <span className="sr-only">Post body</span>
            <textarea
              ref={composerInputRef}
              id="create-post-composer"
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, 5000))}
              placeholder={`What's happening in ${neighborhoodLabel}?`}
              rows={body ? 3 : 1}
              className="min-h-10 w-full resize-none rounded border border-main/[0.08] bg-main/[0.025] px-4 py-2.5 text-sm font-light text-main outline-none transition placeholder:text-sub/50 focus:border-brand-primary/30 focus:bg-main/[0.04]"
            />
          </label>

          {isPoll ? (
            <div className="mt-3 space-y-2">
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[i] = e.target.value.slice(0, 200);
                      setPollOptions(next);
                    }}
                    placeholder={`Option ${i + 1}`}
                    className="min-h-9 flex-1 rounded border border-main/[0.08] bg-main/[0.025] px-3 text-sm font-light text-main outline-none transition placeholder:text-sub/40 focus:border-brand-primary/30"
                  />
                  {pollOptions.length > 2 ? (
                    <button
                      type="button"
                      aria-label="Remove option"
                      onClick={() => setPollOptions(pollOptions.filter((_, j) => j !== i))}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded bg-clay/70 text-white hover:bg-clay"
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-3 w-3" aria-hidden="true">
                        <path d="M2 2l12 12M14 2L2 14" strokeLinecap="round" />
                      </svg>
                    </button>
                  ) : null}
                </div>
              ))}
              {pollOptions.length < 10 ? (
                <button
                  type="button"
                  onClick={() => setPollOptions([...pollOptions, ""])}
                  className="text-[11px] font-semibold text-brand-primary hover:text-brand-primary/75"
                >
                  + Add option
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-main/[0.06] pt-4">
        <div className="flex items-center gap-2">
          <label className="inline-flex min-h-9 items-center gap-2 rounded border border-main/[0.08] px-3 text-[10px] font-semibold tracking-[0.14em] uppercase text-sub">
            <span>Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as FeedPostType)}
              className="bg-transparent text-main outline-none"
            >
              {postTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value} disabled={opt.comingSoon}>
                  {opt.label}{opt.comingSoon ? " (coming soon)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded border border-main/[0.08] px-3 text-[10px] font-semibold tracking-[0.14em] uppercase text-sub transition hover:border-main/20 hover:text-main">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              className="accent-brand-primary"
            />
            Anonymous
          </label>
        </div>

        <button
          type="submit"
          disabled={!canSubmit}
          className="min-h-9 rounded bg-brand-primary px-6 text-[11px] font-semibold tracking-[0.14em] uppercase text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-40 shadow-[0_4px_12px_rgba(181,90,42,0.22)]"
        >
          {isSubmitting ? "Publishing…" : "Post"}
        </button>
      </div>

      {/* Nielsen #9: plain-language error with recovery action */}
      {submitError ? (
        <div className="mt-3 rounded border border-clay/20 bg-clay/[0.06] px-4 py-3" role="alert">
          <p className="text-[11px] font-semibold text-clay">Couldn't publish</p>
          <p className="mt-0.5 text-xs font-light text-clay/80">{submitError}</p>
        </div>
      ) : null}
    </form>
  );
}

function RightSidebar() {
  const user = useAuthStore((state) => state.user);
  const items = useFeedStore((state) => state.items);
  const isInitialLoading = useFeedStore((state) => state.isInitialLoading);
  const isRefreshing = useFeedStore((state) => state.isRefreshing);
  const error = useFeedStore((state) => state.error);

  const feedSignals = useMemo(() => {
    const alerts = items.filter((item) => item.type === "ALERT").slice(0, 3);
    const events = items.filter((item) => item.type === "EVENT").slice(0, 3);
    const activeDiscussions = [...items]
      .filter((item) => item.commentCount > 0)
      .sort((a, b) => b.commentCount - a.commentCount)
      .slice(0, 3);
    const replyCount = items.reduce((n, item) => n + item.commentCount, 0);
    const latest = items.slice(0, 3);
    return { activeDiscussions, alerts, events, latest, replyCount };
  }, [items]);

  if (!user?.neighborhoodId) return null;

  const statGrid = [
    ["Posts", items.length.toString()],
    ["Replies", feedSignals.replyCount.toString()],
    ["Alerts", feedSignals.alerts.length.toString()],
    ["Events", feedSignals.events.length.toString()],
  ] as const;

  return (
    <aside className="hidden w-60 shrink-0 lg:block">
      <div className="sticky top-24 space-y-3">

        {/* Neighborhood snapshot */}
        <section className="rounded-lg border border-main/[0.07] bg-surface warm-shadow p-5">
          <div className="mb-5 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-[0.22em] uppercase text-sub">
              Snapshot
            </span>
            <Icon name="shield" className="h-4 w-4 text-brand-primary" aria-hidden="true" />
          </div>

          {isInitialLoading ? (
            <div className="space-y-2">
              {[28, 36, 24].map((w) => (
                <div key={w} className={`h-3 w-${w} padosan-shimmer rounded-lg`} />
              ))}
            </div>
          ) : error ? (
            <p className="text-xs font-light text-sub">{error}</p>
          ) : (
            <dl className="grid grid-cols-2 gap-2.5">
              {statGrid.map(([label, value]) => (
                <div
                  key={label}
                  className="rounded border border-main/[0.05] bg-main/[0.02] px-3 py-3"
                >
                  <dt className="text-[10px] tracking-[0.14em] uppercase text-sub">{label}</dt>
                  <dd className="font-serif mt-1.5 text-xl font-normal text-main">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {/* Latest posts */}
        <section className="rounded-lg border border-main/[0.07] bg-surface warm-shadow p-5">
          <div className="mb-4 flex items-center justify-between border-b border-main/[0.06] pb-3">
            <span className="text-[10px] font-semibold tracking-[0.22em] uppercase text-sub">
              Latest
            </span>
            <Icon name="spark" className="h-4 w-4 text-brand-primary" aria-hidden="true" />
          </div>

          {isInitialLoading || isRefreshing ? (
            <div className="space-y-3">
              <div className="h-10 padosan-shimmer rounded-lg" />
              <div className="h-10 padosan-shimmer rounded-lg" />
            </div>
          ) : feedSignals.latest.length === 0 ? (
            <p className="text-xs font-light text-sub">No neighborhood activity loaded yet.</p>
          ) : (
            <ul className="space-y-4">
              {feedSignals.latest.map((post) => (
                <li key={post.id}>
                  <p className="line-clamp-2 text-xs font-semibold leading-5 text-main">
                    {summarizePost(post)}
                  </p>
                  <p className="mt-1 text-[10px] text-sub" suppressHydrationWarning>
                    {post.author.displayName} · {formatPostDate(post.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Upcoming events */}
        {feedSignals.events.length > 0 ? (
          <section className="rounded-lg border border-main/[0.07] bg-surface warm-shadow p-5">
            <div className="mb-4 border-b border-main/[0.06] pb-3">
              <span className="text-[10px] font-semibold tracking-[0.22em] uppercase text-sub">
                Upcoming
              </span>
            </div>
            <div className="space-y-4">
              {feedSignals.events.map((post) => (
                <div key={post.id} className="flex gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded border border-accent-warm/20 bg-accent-warm/[0.06] text-[10px] font-semibold tracking-[0.06em] text-accent-warm" suppressHydrationWarning>
                    {formatPostDate(post.createdAt)}
                  </span>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-xs font-semibold leading-5 text-main">
                      {summarizePost(post)}
                    </p>
                    <p className="mt-1 text-[10px] text-sub">{post.author.displayName}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <p className="px-2 text-[10px] tracking-[0.08em] text-sub/50">© 2026 Padosan India</p>
      </div>
    </aside>
  );
}

function MobileBottomNavigation({
  activeType,
  canCreatePost,
  canUseFeedControls,
  onStartPost,
}: {
  activeType: FilterTarget;
  canCreatePost: boolean;
  canUseFeedControls: boolean;
  onStartPost: () => void;
}) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 glass border-b-0 border-x-0 border-t border-main/[0.07] pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="grid h-16 grid-cols-4 items-center">
        {mobileNavItems.map((item) => {
          const isActive = item.type === activeType;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => selectFeedFilter(item.type)}
              disabled={!canUseFeedControls}
              className={`flex h-full flex-col items-center justify-center gap-1.5 text-[10px] font-semibold tracking-[0.1em] uppercase transition ${
                isActive ? "text-brand-primary" : "text-sub"
              } disabled:cursor-not-allowed disabled:opacity-40`}
            >
              <Icon name={item.icon} className="h-5 w-5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={onStartPost}
          disabled={!canCreatePost}
          className="relative flex h-full flex-col items-center justify-center gap-1.5 text-[10px] font-semibold tracking-[0.1em] uppercase text-sub disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span className="absolute -top-5 grid h-12 w-12 place-items-center rounded-full bg-brand-primary text-white shadow-[0_8px_28px_rgba(181,90,42,0.32)] ring-4 ring-app-bg">
            <Icon name="plus" className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="mt-7">Post</span>
        </button>
      </div>
    </nav>
  );
}

type AppLayoutProps = {
  initialPostId?: string | null;
};

export function AppLayout({ initialPostId = null }: AppLayoutProps) {
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostId);
  const [pendingDeletePost, setPendingDeletePost] = useState<FeedItem | null>(null);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const clearFeed = useFeedStore((state) => state.clear);
  const activeType = useFeedStore((state) => state.activeType);
  const deletePost = useFeedStore((state) => state.deletePost);

  const displayName =
    user?.displayName ?? user?.name ?? (user?.phone ? displayUserLabel(user.phone) : "Neighbor");
  const avatarUrl = user?.avatarUrl ?? null;
  const neighborhoodLabel = user?.neighborhood
    ? `${user.neighborhood.name}, ${user.neighborhood.city}`
    : "Choose your mohalla";
  const canCreatePost = Boolean(user?.neighborhoodId);
  const canUseFeedControls = Boolean(user?.neighborhoodId);

  useEffect(() => {
    if (initialPostId) {
      setSelectedPostId(initialPostId);
      return;
    }
    const postId = new URLSearchParams(window.location.search).get("post");
    if (postId) setSelectedPostId(postId);
  }, [initialPostId]);

  const handleStartPost = () => composerInputRef.current?.focus();

  const handleOpenPost = (post: FeedItem) => {
    setSelectedPostId(post.id);
    window.history.replaceState(null, "", `/posts/${encodeURIComponent(post.id)}`);
  };

  const handleClosePost = () => {
    setSelectedPostId(null);
    window.history.replaceState(null, "", "/");
  };

  /* Nielsen #3 & #5: instead of window.confirm, surface an intentional inline
     modal that lets the user consciously confirm or escape destructive action. */
  const handleDeletePost = (post: FeedItem) => {
    setPendingDeletePost(post);
  };

  const confirmDelete = async () => {
    if (!pendingDeletePost) return;
    await deletePost(pendingDeletePost.id);
    setPendingDeletePost(null);
  };

  const handleLogout = async () => {
    await logout();
    clearFeed();
    setSearchQuery("");
    setSelectedPostId(null);
  };

  return (
    <div className="padosan-atmo-glow padosan-grain min-h-dvh bg-app-bg text-main">
      <TopNavigation
        activeType={activeType}
        avatarUrl={avatarUrl}
        canUseFeedControls={canUseFeedControls}
        displayName={displayName}
        onLogout={() => void handleLogout()}
        onSearchChange={setSearchQuery}
        searchQuery={searchQuery}
      />

      <main className="mx-auto flex w-full max-w-7xl justify-center gap-6 px-4 pb-24 pt-20 sm:px-6 lg:px-8">
        <LeftSidebar
          activeType={activeType}
          canUseFeedControls={canUseFeedControls}
          displayName={displayName}
          neighborhoodLabel={neighborhoodLabel}
        />

        <section
          id="feed"
          className="w-full max-w-2xl min-w-0 space-y-3"
          aria-label="Neighborhood feed"
        >
          {canCreatePost ? (
            <CreatePostPrompt
              composerInputRef={composerInputRef}
              displayName={displayName}
              neighborhoodLabel={neighborhoodLabel}
            />
          ) : null}

          <FeedLayout
            embedded
            showFilters={false}
            onDeletePost={handleDeletePost}
            onEditPost={handleOpenPost}
            onOpenPost={handleOpenPost}
            onStartPost={canCreatePost ? handleStartPost : undefined}
            searchQuery={searchQuery}
          />
        </section>

        <RightSidebar />
      </main>

      <MobileBottomNavigation
        activeType={activeType}
        canCreatePost={canCreatePost}
        canUseFeedControls={canUseFeedControls}
        onStartPost={handleStartPost}
      />

      {selectedPostId && user?.neighborhoodId ? (
        <PostDetailPanel onClose={handleClosePost} postId={selectedPostId} />
      ) : null}

      {/* Nielsen #3 & #5: warm inline delete confirmation — replaces window.confirm */}
      {pendingDeletePost ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-main/20 px-4 py-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm post removal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingDeletePost(null);
          }}
        >
          <div className="glass-raised w-full max-w-sm rounded-lg px-8 py-8 padosan-rise-in">
            <p className="text-base font-semibold text-main">
              Remove this post from the mohalla?
            </p>
            <p className="mt-2 text-sm font-light leading-6 text-sub">
              &ldquo;{String(summarizePost(pendingDeletePost) ?? "").slice(0, 80)}&rdquo; will be
              removed for everyone. This can't be undone.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="flex-1 min-h-11 rounded bg-clay px-4 text-sm font-semibold text-white transition hover:bg-clay/85 focus:outline-none focus:ring-2 focus:ring-clay/40"
              >
                Yes, remove
              </button>
              <button
                type="button"
                onClick={() => setPendingDeletePost(null)}
                className="flex-1 min-h-11 rounded border border-main/[0.10] px-4 text-sm font-semibold text-main transition hover:bg-main/[0.04] focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              >
                Keep it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
