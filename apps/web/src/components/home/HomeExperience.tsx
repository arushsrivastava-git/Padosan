"use client";

import { useEffect } from "react";

import { useAuthStore } from "@padosan/client";

import { AppLayout } from "../layout/AppLayout";
import { LandingPage } from "../landing/LandingPage";

export function HomeExperience() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const hydrate = useAuthStore((state) => state.hydrate);

  useEffect(() => {
    if (status === "idle") {
      void hydrate();
    }
  }, [hydrate, status]);

  if (status === "idle" || status === "hydrating") {
    return (
      <div className="grid min-h-dvh place-items-center bg-app-bg px-4">
        <div className="w-full max-w-sm space-y-3" role="status" aria-label="Loading Padosan">
          <div className="h-3 w-24 animate-pulse rounded-lg padosan-shimmer" />
          <div className="h-10 w-full animate-pulse rounded padosan-shimmer" />
          <div className="h-10 w-4/5 animate-pulse rounded padosan-shimmer" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingPage />;
  }

  return <AppLayout />;
}
