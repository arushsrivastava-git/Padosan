"use client";

import { type ReactNode, useEffect, useState } from "react";

import { configureApiClient, type TokenStorage, useAuthStore, useFeedStore } from "@padosan/client";

const browserTokenStorage: TokenStorage = {
  getItem(key) {
    return window.localStorage.getItem(key);
  },
  setItem(key, value) {
    window.localStorage.setItem(key, value);
  },
  removeItem(key) {
    window.localStorage.removeItem(key);
  },
};

type WebAppProviderProps = {
  children: ReactNode;
};

/**
 * WebAppProvider is intentionally tiny and client-only.
 *
 * It wires browser storage into the shared API client before the auth store is
 * hydrated. The shared package stays platform-neutral, while the web app owns
 * the browser-specific persistence choice.
 *
 * The API now backs refresh tokens with revocable server sessions. The web app
 * keeps bearer tokens in localStorage so sign-ins persist across tabs and
 * page closes, relying on server-side session revocation for security.
 */
export function WebAppProvider({ children }: WebAppProviderProps) {
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    void configureApiClient({
      baseURL: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api",
      tokenStorage: browserTokenStorage,
      onSessionExpired: async () => {
        await useAuthStore.getState().logout();
        useFeedStore.getState().clear();
      },
    }).finally(() => {
      if (mounted) {
        setIsReady(true);
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  if (!isReady) {
    return (
      <div className="mx-auto grid min-h-dvh w-full max-w-2xl place-items-center bg-app-bg px-4">
        <div className="w-full max-w-sm space-y-3" role="status" aria-label="Preparing app">
          <div className="h-3 w-24 animate-pulse rounded padosan-shimmer" />
          <div className="h-10 w-full animate-pulse rounded padosan-shimmer" />
          <div className="h-10 w-full animate-pulse rounded padosan-shimmer" />
        </div>
      </div>
    );
  }

  return children;
}
