"use client";

import { useState } from "react";

import { AccountPageShell } from "../layout/AccountPageShell";
import { NeighborhoodPicker } from "../neighborhood/NeighborhoodPicker";
import { ProfilePanel } from "./ProfilePanel";

export function ProfilePageExperience() {
  const [showNeighborhoodPicker, setShowNeighborhoodPicker] = useState(false);

  return (
    <AccountPageShell
      description="Manage the public details neighbors see when you post or comment."
      title="Profile"
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <ProfilePanel onChangeNeighborhood={() => setShowNeighborhoodPicker((value) => !value)} />

        {showNeighborhoodPicker ? (
          <div className="min-w-0">
            <NeighborhoodPicker />
          </div>
        ) : (
          <section className="rounded-lg bg-surface warm-shadow p-5 ring-1 ring-main/[0.08]">
            <h2 className="text-base font-semibold text-main">How profile details are used</h2>
            <p className="mt-2 text-sm leading-6 text-sub">
              Your display name, avatar, and bio appear on posts and comments in your verified
              neighborhood feed.
            </p>
          </section>
        )}
      </div>
    </AccountPageShell>
  );
}
