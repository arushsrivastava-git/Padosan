"use client";

import { FormEvent, useState } from "react";

import { useAuthStore, type OtpChannel } from "@padosan/client";

import { NeighborhoodPicker } from "../neighborhood/NeighborhoodPicker";

function compactPhone(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1 $2*****$3");
}

export function AccountSettingsPanel() {
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const requestPhoneChange = useAuthStore((state) => state.requestPhoneChange);
  const verifyPhoneChange = useAuthStore((state) => state.verifyPhoneChange);

  const [newPhone, setNewPhone] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [phoneChannel, setPhoneChannel] = useState<OtpChannel>("SMS");
  const [phoneOtpRequested, setPhoneOtpRequested] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<string | null>(null);
  const [showNeighborhoodPicker, setShowNeighborhoodPicker] = useState(false);

  if (!user) {
    return null;
  }

  const neighborhoodLabel = user.neighborhood
    ? `${user.neighborhood.name}, ${user.neighborhood.city}`
    : "No neighborhood selected";

  const handlePhoneRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPhoneMessage(null);

    try {
      await requestPhoneChange(newPhone, phoneChannel);
      setPhoneOtpRequested(true);
      setPhoneOtp("");
      setPhoneMessage("Verification code sent.");
    } catch {
      // The auth store has already put the displayable error into state.
    }
  };

  const handlePhoneVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPhoneMessage(null);

    try {
      await verifyPhoneChange(newPhone, phoneOtp);
      setNewPhone("");
      setPhoneOtp("");
      setPhoneOtpRequested(false);
      setPhoneMessage("Phone number updated.");
    } catch {
      // The auth store has already put the displayable error into state.
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <section className="rounded-lg bg-surface warm-shadow p-5 ring-1 ring-main/[0.08]">
        <div className="border-b border-main/[0.08] pb-4">
          <h2 className="text-base font-semibold text-main">Phone number</h2>
          <p className="mt-1 text-sm leading-6 text-sub">
            Current: <span className="font-semibold text-main">{compactPhone(user.phone)}</span>
          </p>
        </div>

        <form onSubmit={handlePhoneRequest} className="mt-4 space-y-3">
          <label className="block">
            <span className="text-sm font-semibold text-main">New mobile number</span>
            <input
              type="tel"
              value={newPhone}
              onChange={(event) =>
                setNewPhone(event.target.value.replace(/[^\d+]/g, "").slice(0, 16))
              }
              placeholder="+91 98765 43210"
              className="mt-2 min-h-11 w-full rounded bg-app-bg px-4 text-sm text-main ring-1 ring-main/[0.12] placeholder:text-sub focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            {(["SMS", "WHATSAPP"] as OtpChannel[]).map((channel) => (
              <button
                key={channel}
                type="button"
                aria-pressed={phoneChannel === channel}
                onClick={() => setPhoneChannel(channel)}
                className={`min-h-10 rounded text-sm font-semibold ring-1 transition focus:outline-none focus:ring-2 focus:ring-brand-primary/40 ${
                  phoneChannel === channel
                    ? "bg-brand-primary text-white ring-brand-primary"
                    : "bg-surface text-sub ring-main/[0.12] hover:bg-brand-primary/[0.07] hover:text-brand-primary"
                }`}
              >
                {channel === "WHATSAPP" ? "WhatsApp" : "SMS"}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={isLoading || newPhone.trim().length < 10}
            className="min-h-11 w-full rounded bg-brand-primary px-4 text-sm font-semibold text-white transition hover:bg-brand-primary/85 disabled:cursor-not-allowed disabled:opacity-50 shadow-[0_4px_12px_rgba(181,90,42,0.20)]"
          >
            Send phone OTP
          </button>
        </form>

        {phoneOtpRequested ? (
          <form onSubmit={handlePhoneVerify} className="mt-3 flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Phone verification code</span>
              <input
                inputMode="numeric"
                value={phoneOtp}
                onChange={(event) => setPhoneOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="min-h-11 w-full rounded bg-app-bg px-3 text-center text-sm font-semibold tracking-[0.25em] text-main ring-1 ring-main/[0.12] placeholder:text-sub focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
              />
            </label>
            <button
              type="submit"
              disabled={isLoading || phoneOtp.length !== 6}
              className="min-h-11 rounded bg-brand-primary px-4 text-sm font-semibold text-white transition hover:bg-brand-primary/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Verify
            </button>
          </form>
        ) : null}

        {phoneMessage ? (
          <p className="mt-3 text-sm font-medium text-brand-primary" role="status">
            {phoneMessage}
          </p>
        ) : null}
        {error ? (
          <div className="mt-3 rounded border border-clay/20 bg-clay/[0.06] px-3 py-2" role="alert">
            <p className="text-xs font-semibold text-clay">{error}</p>
          </div>
        ) : null}
      </section>

      <section className="rounded-lg bg-surface warm-shadow p-5 ring-1 ring-main/[0.08]">
        <div className="border-b border-main/[0.08] pb-4">
          <h2 className="text-base font-semibold text-main">Neighborhood</h2>
          <p className="mt-1 text-sm leading-6 text-sub">{neighborhoodLabel}</p>
        </div>

        <button
          type="button"
          onClick={() => setShowNeighborhoodPicker((value) => !value)}
          className="mt-4 min-h-11 rounded bg-surface px-4 text-sm font-semibold text-main ring-1 ring-main/[0.10] transition hover:bg-brand-primary/[0.08] hover:text-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2"
        >
          {showNeighborhoodPicker ? "Close neighborhood picker" : "Change neighborhood"}
        </button>

        {showNeighborhoodPicker ? (
          <div className="mt-4">
            <NeighborhoodPicker />
          </div>
        ) : null}
      </section>
    </div>
  );
}
