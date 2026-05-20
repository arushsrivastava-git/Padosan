"use client";

import { AccountPageShell } from "../layout/AccountPageShell";
import { AccountSettingsPanel } from "./AccountSettingsPanel";

export function AccountSettingsPageExperience() {
  return (
    <AccountPageShell
      description="Update sign-in details and the verified neighborhood tied to your account."
      title="Account settings"
    >
      <AccountSettingsPanel />
    </AccountPageShell>
  );
}
