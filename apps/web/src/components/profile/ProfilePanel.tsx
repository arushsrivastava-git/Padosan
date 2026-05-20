"use client";

import { type ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";

import { useAuthStore, type OtpChannel } from "@padosan/client";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB — mirrors the server limit

type ProfilePanelProps = {
  onChangeNeighborhood: () => void;
};

function compactPhone(phone: string) {
  return phone.replace(/^(\+91)(\d{2})\d{5}(\d{3})$/, "$1 $2*****$3");
}

export function ProfilePanel({ onChangeNeighborhood }: ProfilePanelProps) {
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const uploadAvatar = useAuthStore((state) => state.uploadAvatar);
  const removeAvatar = useAuthStore((state) => state.deleteAvatar);
  const requestPhoneChange = useAuthStore((state) => state.requestPhoneChange);
  const verifyPhoneChange = useAuthStore((state) => state.verifyPhoneChange);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [phoneChannel, setPhoneChannel] = useState<OtpChannel>("SMS");
  const [phoneOtpRequested, setPhoneOtpRequested] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user?.displayName ?? "");
    setName(user?.name ?? "");
    setBio(user?.bio ?? "");
  }, [user?.bio, user?.displayName, user?.name]);

  if (!user) return null;

  // Photo is uploaded immediately on file select — saved to the server right away.
  // The store updates user.avatarUrl on success, so the avatar reflects instantly.
  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPhotoError(null);

    if (file.size > MAX_FILE_BYTES) {
      setPhotoError("Photo must be under 5 MB. Try a smaller image.");
      return;
    }

    setIsUploadingPhoto(true);
    try {
      await uploadAvatar(file);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Couldn't upload photo. Try again.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setPhotoError(null);
    setIsUploadingPhoto(true);
    try {
      await removeAvatar();
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Couldn't remove photo. Try again.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleProfileSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveMessage(null);
    try {
      await updateProfile({
        displayName: displayName.trim() || null,
        name: name.trim() || null,
        bio: bio.trim() || null,
      });
      setSaveMessage("Profile saved.");
    } catch {
      // error in auth store state
    }
  };

  const handlePhoneRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPhoneMessage(null);
    try {
      await requestPhoneChange(newPhone, phoneChannel);
      setPhoneOtpRequested(true);
      setPhoneOtp("");
      setPhoneMessage("Verification code sent.");
    } catch {
      // error in auth store state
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
      // error in auth store state
    }
  };

  return (
    <section className="rounded-lg bg-surface warm-shadow p-4 ring-1 ring-main/[0.08]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-main">Profile</h2>
          <p className="mt-1 truncate text-xs text-sub">{compactPhone(user.phone)}</p>
        </div>
        <button
          type="button"
          onClick={onChangeNeighborhood}
          className="shrink-0 rounded bg-brand-primary/[0.08] px-3 py-1.5 text-xs font-semibold text-brand-primary ring-1 ring-brand-primary/20 transition hover:bg-brand-primary hover:text-white focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
        >
          Change area
        </button>
      </div>

      <form onSubmit={handleProfileSubmit} className="mt-4 space-y-3">

        {/* ── Profile photo ── */}
        <div className="flex items-center gap-4 pb-1">
          {/* Tappable circle — uploads on click */}
          <button
            type="button"
            aria-label={user.avatarUrl ? "Change profile photo" : "Upload profile photo"}
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingPhoto}
            className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-main/[0.10] bg-main/[0.04] focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 disabled:cursor-wait"
          >
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.avatarUrl}
                alt="Your profile photo"
                className="h-full w-full object-cover"
              />
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="absolute inset-0 m-auto h-8 w-8 text-sub/50"
                aria-hidden="true"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1.6-4 4.2-6 8-6s6.4 2 8 6" strokeLinecap="round" />
              </svg>
            )}
            {/* Camera overlay on hover / while uploading */}
            <span
              className={`absolute inset-0 flex items-center justify-center rounded-full bg-main/40 transition-opacity ${
                isUploadingPhoto
                  ? "opacity-100"
                  : "opacity-0 group-hover:opacity-100 group-focus:opacity-100"
              }`}
            >
              {isUploadingPhoto ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="white"
                  strokeWidth="1.5"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              )}
            </span>
          </button>

          {/* Actions */}
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingPhoto}
              className="text-xs font-semibold text-brand-primary transition hover:text-brand-primary/70 focus:outline-none disabled:opacity-50"
            >
              {user.avatarUrl ? "Change photo" : "Upload photo"}
            </button>
            {user.avatarUrl ? (
              <>
                <span className="mx-1.5 text-sub/40" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  disabled={isUploadingPhoto}
                  className="text-xs font-semibold text-sub transition hover:text-clay focus:outline-none disabled:opacity-50"
                >
                  Remove
                </button>
              </>
            ) : null}
            <p className="mt-1 text-[10px] font-light text-sub/60">
              JPG, PNG, or WebP · max 5 MB · saved instantly
            </p>
          </div>
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="sr-only"
          tabIndex={-1}
          onChange={handlePhotoChange}
        />

        {photoError ? (
          <div className="rounded border border-clay/20 bg-clay/[0.06] px-3 py-2" role="alert">
            <p className="text-xs font-semibold text-clay">{photoError}</p>
          </div>
        ) : null}

        <label className="block">
          <span className="text-xs font-semibold text-sub">Display name</span>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value.slice(0, 80))}
            className="mt-1 min-h-10 w-full rounded bg-app-bg px-3 text-sm text-main ring-1 ring-main/[0.12] focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-sub">Full name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 120))}
            className="mt-1 min-h-10 w-full rounded bg-app-bg px-3 text-sm text-main ring-1 ring-main/[0.12] focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-sub">Bio</span>
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value.slice(0, 280))}
            rows={3}
            className="mt-1 w-full resize-none rounded bg-app-bg px-3 py-2 text-sm leading-6 text-main ring-1 ring-main/[0.12] focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        </label>
        <button
          type="submit"
          disabled={isLoading}
          className="min-h-10 w-full rounded bg-brand-primary px-4 text-sm font-semibold text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-50 shadow-[0_4px_12px_rgba(181,90,42,0.20)]"
        >
          {isLoading ? "Saving…" : "Save profile"}
        </button>
      </form>

      <form onSubmit={handlePhoneRequest} className="mt-5 border-t border-main/[0.08] pt-4">
        <label className="block">
          <span className="text-xs font-semibold text-sub">New mobile number</span>
          <input
            type="tel"
            value={newPhone}
            onChange={(event) => setNewPhone(event.target.value.replace(/[^\d+]/g, "").slice(0, 16))}
            placeholder="+91 98765 43210"
            className="mt-1 min-h-10 w-full rounded bg-app-bg px-3 text-sm text-main ring-1 ring-main/[0.12] placeholder:text-sub focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["SMS", "WHATSAPP"] as OtpChannel[]).map((channel) => (
            <button
              key={channel}
              type="button"
              aria-pressed={phoneChannel === channel}
              onClick={() => setPhoneChannel(channel)}
              className={`min-h-9 rounded text-xs font-semibold ring-1 transition focus:outline-none focus:ring-2 focus:ring-brand-primary/40 ${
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
          className="mt-3 min-h-10 w-full rounded bg-surface px-4 text-sm font-semibold text-main ring-1 ring-main/[0.12] transition hover:bg-brand-primary/[0.08] hover:text-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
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
              className="min-h-10 w-full rounded bg-app-bg px-3 text-center text-sm font-semibold tracking-[0.25em] text-main ring-1 ring-main/[0.12] placeholder:text-sub focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
            />
          </label>
          <button
            type="submit"
            disabled={isLoading || phoneOtp.length !== 6}
            className="min-h-10 rounded bg-brand-primary px-4 text-sm font-semibold text-white transition hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Verify
          </button>
        </form>
      ) : null}

      {saveMessage || phoneMessage ? (
        <p className="mt-3 text-xs font-medium text-brand-primary" role="status">
          {phoneMessage ?? saveMessage}
        </p>
      ) : null}
      {error ? (
        <div className="mt-3 rounded border border-clay/20 bg-clay/[0.06] px-3 py-2" role="alert">
          <p className="text-xs font-semibold text-clay">{error}</p>
        </div>
      ) : null}
    </section>
  );
}
