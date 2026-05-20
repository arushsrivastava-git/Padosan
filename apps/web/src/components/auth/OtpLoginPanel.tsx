"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import { useAuthStore, type OtpChannel } from "@padosan/client";

const channelOptions: Array<{ label: string; value: OtpChannel }> = [
  { label: "SMS", value: "SMS" },
  { label: "WhatsApp", value: "WHATSAPP" },
];

function normalizeVisiblePhone(value: string) {
  return value.replace(/[^\d+]/g, "").slice(0, 16);
}

function isOtpReady(value: string) {
  return /^\d{6}$/.test(value);
}

type OtpLoginPanelProps = {
  eyebrow?: string;
  title?: string;
  description?: string;
};

export function OtpLoginPanel({
  eyebrow = "Padosan",
  title = "Sign in with phone",
  description = "No passwords. Your neighborhood feed stays tied to your verified number.",
}: OtpLoginPanelProps = {}) {
  const requestOtp = useAuthStore((state) => state.requestOtp);
  const verifyOtp = useAuthStore((state) => state.verifyOtp);
  const status = useAuthStore((state) => state.status);
  const error = useAuthStore((state) => state.error);
  const otpState = useAuthStore((state) => state.otp);

  const [phone, setPhone] = useState(otpState.phone ?? "");
  const [otp, setOtp] = useState("");
  const [channel, setChannel] = useState<OtpChannel>("SMS");
  const [otpRequested, setOtpRequested] = useState(Boolean(otpState.phone));
  const [cooldownSeconds, setCooldownSeconds] = useState(otpState.retryAfterSeconds ?? 0);

  const isRequestingOtp = status === "requesting_otp";
  const isVerifyingOtp = status === "verifying_otp";
  const isBusy = isRequestingOtp || isVerifyingOtp;
  const canRequestOtp = phone.trim().length >= 10 && !isBusy && cooldownSeconds <= 0;
  const canVerifyOtp = otpRequested && isOtpReady(otp) && !isBusy;

  useEffect(() => {
    if (!otpState.retryAfterSeconds) return;
    setCooldownSeconds(otpState.retryAfterSeconds);
  }, [otpState.retryAfterSeconds]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timeout = window.setTimeout(() => {
      setCooldownSeconds((s) => Math.max(0, s - 1));
    }, 1_000);
    return () => window.clearTimeout(timeout);
  }, [cooldownSeconds]);

  const helperText = useMemo(() => {
    if (cooldownSeconds > 0) return `Try again in ${cooldownSeconds}s.`;
    if (otpRequested) return "Enter the 6-digit code sent to your phone.";
    return "Use your Indian mobile number.";
  }, [cooldownSeconds, otpRequested]);

  const handleRequestOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRequestOtp) return;
    try {
      await requestOtp(phone, channel);
      setOtpRequested(true);
      setOtp("");
      setCooldownSeconds(45);
    } catch {
      // error stored in auth state
    }
  };

  const handleVerifyOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canVerifyOtp) return;
    try {
      await verifyOtp(phone, otp);
    } catch {
      // error stored in auth state
    }
  };

  return (
    <section className="mx-auto w-full max-w-sm px-7 py-12 sm:px-8">

      {/* Header */}
      <div className="mb-10">
        <p className="text-[10px] font-semibold tracking-[0.32em] uppercase text-brand-primary">
          {eyebrow}
        </p>
        {/* Editorial serif for panel title */}
        <h1 className="font-serif mt-4 text-2xl font-normal tracking-tight text-main">{title}</h1>
        <p className="mt-3 text-xs font-light leading-6 text-sub">{description}</p>
      </div>

      {/* Phone form */}
      <form onSubmit={handleRequestOtp} className="space-y-4">
        <div>
          <label
            htmlFor="phone"
            className="text-[10px] font-semibold tracking-[0.18em] uppercase text-sub"
          >
            Mobile number
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(normalizeVisiblePhone(e.target.value))}
            placeholder="+91 98765 43210"
            disabled={isBusy}
            className="mt-2 w-full rounded border border-main/[0.10] bg-surface px-4 py-3 text-sm text-main outline-none transition placeholder:text-sub/50 focus:border-brand-primary/40 focus:ring-2 focus:ring-brand-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>

        {/* Channel toggle — Nielsen #6: keep choices visible */}
        <fieldset className="grid grid-cols-2 gap-2" disabled={isBusy}>
          <legend className="sr-only">OTP delivery channel</legend>
          {channelOptions.map((option) => {
            const selected = option.value === channel;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setChannel(option.value)}
                className={`rounded border px-3 py-2.5 text-[11px] font-semibold tracking-[0.14em] uppercase transition focus:outline-none focus:ring-2 focus:ring-brand-primary/30 ${
                  selected
                    ? "border-brand-primary/40 bg-brand-primary/[0.08] text-brand-primary"
                    : "border-main/[0.10] text-sub hover:border-main/20 hover:text-main"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {option.label}
              </button>
            );
          })}
        </fieldset>

        <button
          type="submit"
          disabled={!canRequestOtp}
          className="w-full rounded bg-brand-primary py-3 text-[11px] font-semibold tracking-[0.16em] uppercase text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 focus:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-40 shadow-[0_4px_14px_rgba(181,90,42,0.24)]"
        >
          {isRequestingOtp
            ? "Sending code…"
            : cooldownSeconds > 0
              ? `Resend in ${cooldownSeconds}s`
              : otpRequested
                ? "Resend code"
                : "Send code"}
        </button>
      </form>

      {/* OTP verify form — Nielsen #7: visible next step after code is sent */}
      {otpRequested ? (
        <form onSubmit={handleVerifyOtp} className="mt-8 space-y-4">
          <div>
            <label
              htmlFor="otp"
              className="text-[10px] font-semibold tracking-[0.18em] uppercase text-sub"
            >
              Verification code
            </label>
            <input
              id="otp"
              name="otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              disabled={isBusy}
              className="mt-2 w-full rounded border border-main/[0.10] bg-surface px-4 py-3 text-center text-xl font-semibold tracking-[0.4em] text-main outline-none transition placeholder:text-sub/25 focus:border-brand-primary/40 focus:ring-2 focus:ring-brand-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={!canVerifyOtp}
            className="w-full rounded bg-brand-primary py-3 text-[11px] font-semibold tracking-[0.16em] uppercase text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-40 shadow-[0_4px_14px_rgba(181,90,42,0.24)]"
          >
            {isVerifyingOtp ? "Verifying…" : "Verify and continue"}
          </button>
        </form>
      ) : null}

      <p className="mt-5 text-xs font-light text-sub" aria-live="polite">
        {helperText}
      </p>

      {/* Nielsen #9: error must be plain language + offer a direct path to fix */}
      {error ? (
        <div
          className="mt-4 rounded border border-clay/20 bg-clay/[0.06] px-4 py-3"
          role="alert"
        >
          <p className="text-[11px] font-semibold text-clay">Something didn't go through</p>
          <p className="mt-1 text-xs font-light leading-5 text-clay/80">{error}</p>
          <button
            type="button"
            onClick={() => { setOtp(""); }}
            className="mt-2 text-xs font-semibold text-brand-primary underline underline-offset-2 focus:outline-none"
          >
            Clear and try again
          </button>
        </div>
      ) : null}
    </section>
  );
}
