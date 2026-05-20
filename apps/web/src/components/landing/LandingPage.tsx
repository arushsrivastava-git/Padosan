"use client";

import { useMemo, useState } from "react";

import { OtpLoginPanel } from "../auth/OtpLoginPanel";

type AuthIntent = "join" | "create" | "sign-in";

type LandingPageProps = {
  initialAuthIntent?: AuthIntent | null;
};

const authCopy: Record<AuthIntent, { title: string; description: string }> = {
  join: {
    title: "Create your account",
    description: "Join with your phone number, then verify your neighborhood to unlock your feed.",
  },
  create: {
    title: "Create your account",
    description:
      "Your Padosan account starts with a phone check and stays tied to your verified area.",
  },
  "sign-in": {
    title: "Sign in with phone",
    description: "Use the same phone number you used for Padosan. We will send a quick OTP.",
  },
};

const previewPosts = [
  {
    type: "ALERT" as const,
    label: "Heads up",
    title: "Water pressure low near 12th Main until 6 PM.",
    time: "4m ago",
  },
  {
    type: "EVENT" as const,
    label: "Event",
    title: "Park cleanup starts at 5:30 by the east gate.",
    time: "12m ago",
  },
  {
    type: "MARKETPLACE" as const,
    label: "Bazaar",
    title: "Fresh Alphonso mangoes at the metro fruit cart.",
    time: "1h ago",
  },
];

const features: Array<[string, string]> = [
  ["Verified mohallas", "Join the area you actually live in before reading or posting."],
  ["Local signals", "Alerts, events, recommendations, and bazaar — easy to scan."],
  ["Phone-first access", "OTP sign-in keeps onboarding under 30 seconds, no passwords."],
];

const typeAccent: Record<string, string> = {
  ALERT: "border-l-accent-warm text-accent-warm",
  EVENT: "border-l-brand-primary text-brand-primary",
  MARKETPLACE: "border-l-main/20 text-sub",
};

export function LandingPage({ initialAuthIntent = null }: LandingPageProps) {
  const [authIntent, setAuthIntent] = useState<AuthIntent | null>(initialAuthIntent);
  const activeCopy = useMemo(
    () => (authIntent ? authCopy[authIntent] : authCopy.join),
    [authIntent],
  );

  return (
    <div className="padosan-atmo-glow padosan-grain min-h-dvh bg-app-bg text-main">

      {/* ── Header ──────────────────────────────────────────────── */}
      <header className="relative z-20 mx-auto flex min-h-20 w-full max-w-7xl items-center justify-between px-6 lg:px-12">
        <a href="#home" className="flex items-center gap-4" aria-label="Padosan home">
          <span aria-hidden="true" className="block h-px w-8 bg-brand-primary" />
          <span className="text-[11px] font-semibold tracking-[0.28em] uppercase text-main">
            Padosan
          </span>
        </a>

        <nav className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAuthIntent("sign-in")}
            className="inline-flex min-h-10 items-center rounded px-5 text-[11px] font-semibold tracking-[0.14em] uppercase text-sub border border-main/[0.10] transition hover:border-main/20 hover:text-main focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 focus:ring-offset-app-bg"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setAuthIntent("join")}
            className="inline-flex min-h-10 items-center rounded px-5 text-[11px] font-semibold tracking-[0.14em] uppercase text-white bg-brand-primary transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 focus:ring-offset-app-bg shadow-[0_4px_14px_rgba(181,90,42,0.28)]"
          >
            Join
          </button>
        </nav>
      </header>

      <main id="home">

        {/* ── Hero ────────────────────────────────────────────────── */}
        <section className="relative isolate overflow-hidden border-y border-main/[0.05]">

          {/* Floating preview panel — desktop only */}
          <div
            className="absolute right-0 top-1/2 -translate-y-1/2 hidden w-[44rem] lg:block"
            aria-hidden="true"
          >
            <div className="grid grid-cols-[1fr_0.76fr] gap-3 pr-12">
              {/* Post previews */}
              <div className="space-y-3 pt-8">
                {previewPosts.map((post) => {
                  const accent = typeAccent[post.type] ?? "border-l-main/20 text-sub";
                  const [borderClass, textClass] = accent.split(" ");
                  return (
                    <article
                      key={post.label}
                      className={`glass rounded-lg border-l-[3px] ${borderClass} px-5 py-4`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-semibold tracking-[0.24em] uppercase ${textClass}`}>
                          {post.label}
                        </span>
                        <span className="text-[10px] text-sub">{post.time}</span>
                      </div>
                      <p className="mt-3 text-sm font-semibold leading-6 text-main">
                        {post.title}
                      </p>
                    </article>
                  );
                })}
              </div>

              {/* Stats + area cards */}
              <div className="space-y-3">
                <div className="glass rounded-lg p-5">
                  <p className="text-[10px] font-semibold tracking-[0.24em] uppercase text-brand-primary">
                    Snapshot
                  </p>
                  <dl className="mt-5 grid grid-cols-2 gap-4">
                    {(
                      [
                        ["24", "Posts"],
                        ["81", "Replies"],
                        ["6", "Alerts"],
                        ["3", "Events"],
                      ] as const
                    ).map(([value, label]) => (
                      <div key={label}>
                        <dd className="font-serif text-3xl font-normal text-main">{value}</dd>
                        <dt className="mt-1 text-[10px] tracking-[0.16em] uppercase text-sub">
                          {label}
                        </dt>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="glass rounded-lg p-5">
                  <p className="text-[10px] font-semibold tracking-[0.24em] uppercase text-brand-primary">
                    Verified area
                  </p>
                  <p className="mt-3 text-base font-semibold text-main">Indiranagar</p>
                  <p className="mt-1 text-xs font-light text-sub leading-5">Bengaluru, Karnataka</p>
                  <p className="mt-3 text-[10px] font-light leading-5 text-sub/70">
                    Only people from your mohalla can post here.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Hero copy */}
          <div className="relative z-10 mx-auto grid min-h-[86dvh] w-full max-w-7xl items-center px-6 py-20 lg:px-12">
            <div className="max-w-2xl">
              <p className="text-[10px] font-semibold tracking-[0.36em] uppercase text-brand-primary mb-10">
                Neighborhood-first social
              </p>

              {/* Editorial serif heading — DM Serif Display */}
              <h1 className="font-serif text-[clamp(3rem,9vw,6.5rem)] font-normal leading-[0.92] tracking-[-0.02em] text-main">
                Your<br />
                <em className="italic text-sub/60">galli,</em>
                <br />
                your<br />
                feed.
              </h1>

              <p className="mt-10 max-w-[28rem] text-sm font-light leading-7 text-sub">
                A quieter local feed for alerts, events, recommendations, and marketplace posts
                from the people who actually live nearby.
              </p>

              <div className="mt-12 flex items-center gap-8">
                <button
                  type="button"
                  onClick={() => setAuthIntent("join")}
                  className="group inline-flex min-h-12 items-center gap-4 rounded bg-brand-primary px-8 text-[11px] font-semibold tracking-[0.18em] uppercase text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 focus:ring-offset-app-bg shadow-[0_6px_20px_rgba(181,90,42,0.30)]"
                >
                  Enter the mohalla
                  <span
                    aria-hidden="true"
                    className="block h-px w-5 bg-current transition-all duration-300 group-hover:w-8"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setAuthIntent("sign-in")}
                  className="text-[11px] font-semibold tracking-[0.18em] uppercase text-sub transition hover:text-main focus:outline-none focus:text-main"
                >
                  Already a member
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ── Feature pillars ─────────────────────────────────────── */}
        <section
          className="mx-auto grid w-full max-w-7xl grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-main/[0.06]"
          aria-label="Key features"
        >
          {features.map(([title, body], index) => (
            <article
              key={title}
              className={`px-8 py-14 ${index === 0 ? "lg:pl-12" : ""} ${index === 2 ? "lg:pr-12" : ""}`}
            >
              <span aria-hidden="true" className="block h-px w-8 bg-brand-primary mb-8" />
              <h2 className="text-[11px] font-semibold tracking-[0.22em] uppercase text-main">
                {title}
              </h2>
              <p className="mt-4 text-xs font-light leading-7 text-sub">{body}</p>
            </article>
          ))}
        </section>
      </main>

      {/* ── Auth dialog ─────────────────────────────────────────── */}
      {authIntent ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-main/20 px-4 py-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={activeCopy.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthIntent(null);
          }}
        >
          <div className="relative max-h-full w-full max-w-md overflow-y-auto glass-raised rounded-lg">
            {/* Close — Nielsen #3: always give the user a way out */}
            <button
              type="button"
              onClick={() => setAuthIntent(null)}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded border border-main/[0.10] text-[11px] text-sub transition hover:border-main/20 hover:text-main focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
              aria-label="Close sign-in panel"
            >
              ✕
            </button>
            <OtpLoginPanel
              description={activeCopy.description}
              eyebrow="Padosan"
              title={activeCopy.title}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
