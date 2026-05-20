"use client";

import { type ReactNode } from "react";

import { useAuthStore, useFeedStore } from "@padosan/client";

type AuthShellProps = {
  children: ReactNode;
};

function displayUserLabel(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1 $2*****$3");
}

/**
 * AuthShell keeps session controls outside the feed component. The feed remains
 * a content surface; authentication actions stay in a compact top utility row.
 */
export function AuthShell({ children }: AuthShellProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const clearFeed = useFeedStore((state) => state.clear);

  const handleLogout = async () => {
    await logout();
    clearFeed();
  };

  return (
    <div className="min-h-dvh bg-app-bg">
      {user ? (
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 border-b border-main/[0.08] px-4 py-2.5 sm:px-5">
          <p className="min-w-0 truncate text-xs text-sub">
            Signed in as{" "}
            <span className="font-medium text-main">
              {user.displayName ?? user.name ?? displayUserLabel(user.phone)}
            </span>
          </p>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="shrink-0 rounded border border-main/[0.10] px-3 py-1.5 text-xs font-medium text-main transition hover:bg-main/[0.04] focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2"
          >
            Log out
          </button>
        </div>
      ) : null}
      {children}
    </div>
  );
}
