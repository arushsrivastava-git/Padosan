"use client";

import Link from "next/link";
import { type ReactNode, useEffect } from "react";

import { useAuthStore, useFeedStore, type AuthUser } from "@padosan/client";

import { OtpLoginPanel } from "../auth/OtpLoginPanel";
import { AuthenticatedHeader } from "./AuthenticatedHeader";

type AccountPageShellProps = {
  children: ReactNode;
  description: string;
  title: string;
};

function displayUserLabel(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1 $2*****$3");
}

function userDisplayName(user: AuthUser) {
  return user.displayName ?? user.name ?? displayUserLabel(user.phone);
}

export function AccountPageShell({ children, description, title }: AccountPageShellProps) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const hydrate = useAuthStore((state) => state.hydrate);
  const logout = useAuthStore((state) => state.logout);
  const clearFeed = useFeedStore((state) => state.clear);

  useEffect(() => {
    if (status === "idle") {
      void hydrate();
    }
  }, [hydrate, status]);

  const handleLogout = async () => {
    await logout();
    clearFeed();
  };

  if (status === "idle" || status === "hydrating") {
    return (
      <div className="grid min-h-dvh place-items-center bg-app-bg px-4">
        <div className="w-full max-w-sm space-y-3" role="status" aria-label="Loading account">
          <div className="h-3 w-24 animate-pulse rounded padosan-shimmer" />
          <div className="h-10 w-full animate-pulse rounded padosan-shimmer" />
          <div className="h-10 w-4/5 animate-pulse rounded padosan-shimmer" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh bg-app-bg">
        <header className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="text-xl font-semibold tracking-normal text-main">
            Mu<span className="text-brand-primary">halla</span>
          </Link>
        </header>
        <main className="mx-auto w-full max-w-md px-4 pt-8">
          <OtpLoginPanel
            description="Sign in before opening profile and account settings."
            title="Sign in with phone"
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-app-bg text-main">
      <AuthenticatedHeader avatarUrl={user.avatarUrl ?? null} displayName={userDisplayName(user)} onLogout={() => void handleLogout()} />
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-24 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link
            href="/"
            className="text-sm font-semibold text-brand-primary transition hover:text-accent-warm"
          >
            Back to feed
          </Link>
          <h1 className="mt-3 text-3xl font-semibold tracking-normal text-main">{title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-sub">{description}</p>
        </div>
        {children}
      </main>
    </div>
  );
}
