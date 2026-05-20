"use client";

import Link from "next/link";

import { ProfileMenu } from "./ProfileMenu";

type AuthenticatedHeaderProps = {
  avatarUrl?: string | null;
  displayName: string;
  onLogout: () => void;
};

export function AuthenticatedHeader({ avatarUrl, displayName, onLogout }: AuthenticatedHeaderProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-40 glass border-t-0 border-x-0 border-b border-main/[0.07]">
      <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-5 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label="Padosan feed">
          <span className="grid h-9 w-9 place-items-center rounded bg-brand-primary text-sm font-semibold text-white shadow-[0_4px_12px_rgba(181,90,42,0.26)]">
            M
          </span>
          <span className="text-base font-semibold tracking-normal text-main">
            Mu<span className="text-brand-primary">halla</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="hidden min-h-10 items-center rounded bg-surface px-4 text-sm font-semibold text-main ring-1 ring-main/[0.10] transition hover:bg-brand-primary/[0.08] hover:text-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 sm:inline-flex"
          >
            Feed
          </Link>
          <ProfileMenu avatarUrl={avatarUrl} displayName={displayName} onLogout={onLogout} />
        </div>
      </div>
    </header>
  );
}
