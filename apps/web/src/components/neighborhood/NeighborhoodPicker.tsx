"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

import {
  useFeedStore,
  useNeighborhoodStore,
  type NeighborhoodSearchResult,
  type NeighborhoodVerificationMethod,
} from "@padosan/client";

function neighborhoodLocation(neighborhood: NeighborhoodSearchResult) {
  return [neighborhood.district, neighborhood.city, neighborhood.state].filter(Boolean).join(", ");
}

function memberCopy(count: number) {
  if (count === 0) {
    return "New";
  }

  if (count === 1) {
    return "1 member";
  }

  return `${count} members`;
}

export function NeighborhoodPicker() {
  const items = useNeighborhoodStore((state) => state.items);
  const isLoading = useNeighborhoodStore((state) => state.isLoading);
  const isJoining = useNeighborhoodStore((state) => state.isJoining);
  const joinedNeighborhoodId = useNeighborhoodStore((state) => state.joinedNeighborhoodId);
  const error = useNeighborhoodStore((state) => state.error);
  const searchNeighborhoods = useNeighborhoodStore((state) => state.searchNeighborhoods);
  const joinNeighborhood = useNeighborhoodStore((state) => state.joinNeighborhood);
  const clearFeed = useFeedStore((state) => state.clear);

  const [query, setQuery] = useState("");
  const [selectedNeighborhoodId, setSelectedNeighborhoodId] = useState<string | null>(null);
  const [verificationMethod, setVerificationMethod] =
    useState<NeighborhoodVerificationMethod>("PINCODE");
  const [pincode, setPincode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [locationProof, setLocationProof] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const hasResults = items.length > 0;
  const statusText = useMemo(() => {
    if (isLoading) {
      return "Looking nearby…";
    }

    if (!hasResults) {
      return "No matching mohallas loaded yet.";
    }

    return `${items.length} mohalla${items.length === 1 ? "" : "s"} found`;
  }, [hasResults, isLoading, items.length]);

  useEffect(() => {
    void searchNeighborhoods();
  }, [searchNeighborhoods]);

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void searchNeighborhoods(query);
  };

  const handleUseCurrentLocation = () => {
    setProofError(null);

    if (!navigator.geolocation) {
      setProofError("Location is not available in this browser.");
      return;
    }

    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocationProof({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setIsLocating(false);
      },
      () => {
        setProofError("Could not read your current location.");
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 60_000,
        timeout: 10_000,
      },
    );
  };

  const buildJoinInput = () => {
    if (verificationMethod === "PINCODE") {
      const normalizedPincode = pincode.replace(/\D/g, "");

      if (!/^[1-9]\d{5}$/.test(normalizedPincode)) {
        setProofError("Enter a valid 6-digit pincode.");
        return null;
      }

      return {
        verificationMethod,
        pincode: normalizedPincode,
      };
    }

    if (verificationMethod === "LOCATION") {
      if (!locationProof) {
        setProofError("Use current location before joining.");
        return null;
      }

      return {
        verificationMethod,
        latitude: locationProof.latitude,
        longitude: locationProof.longitude,
      };
    }

    const normalizedInviteCode = inviteCode.trim();

    if (normalizedInviteCode.length < 6) {
      setProofError("Enter a valid invite code.");
      return null;
    }

    return {
      verificationMethod,
      inviteCode: normalizedInviteCode,
    };
  };

  const handleJoin = async (neighborhoodId: string) => {
    setProofError(null);
    const input = buildJoinInput();

    if (!input) {
      return;
    }

    await joinNeighborhood(neighborhoodId, input);
    clearFeed();
  };

  return (
    <section className="padosan-rise-in rounded-lg bg-surface warm-shadow-lg p-4 ring-1 ring-main/[0.08] sm:p-5">
      <div className="border-b border-main/[0.08] pb-4">
        <p className="text-xs font-semibold leading-5 text-brand-primary">Choose your mohalla</p>
        <h2 className="font-serif mt-1 text-lg font-normal leading-7 text-main">
          Find your neighborhood
        </h2>
      </div>

      <form onSubmit={handleSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Search neighborhoods</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Area, city, pincode"
            className="min-h-11 w-full rounded bg-app-bg px-4 text-sm text-main ring-1 ring-main/[0.12] transition placeholder:text-sub focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
          />
        </label>
        <button
          type="submit"
          disabled={isLoading}
          className="min-h-11 rounded bg-brand-primary px-5 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(181,90,42,0.26)] transition hover:-translate-y-0.5 hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 disabled:cursor-not-allowed disabled:translate-y-0 disabled:bg-sub/20 disabled:text-sub disabled:shadow-none"
        >
          {isLoading ? "Searching…" : "Search"}
        </button>
      </form>

      {/* Nielsen #1: live status text */}
      <p className="mt-3 text-sm leading-6 text-sub" aria-live="polite">
        {statusText}
      </p>

      {/* Nielsen #9: warm-toned error with context */}
      {error ? (
        <div className="mt-2 rounded border border-clay/20 bg-clay/[0.06] px-3 py-2" role="alert">
          <p className="text-xs font-semibold text-clay">{error}</p>
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {items.map((neighborhood) => {
          const isCurrentJoin = joinedNeighborhoodId === neighborhood.id;

          return (
            <article
              key={neighborhood.id}
              className="rounded-lg bg-app-bg p-4 ring-1 ring-main/[0.08]"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold leading-6 text-main">
                    {neighborhood.name}
                  </h3>
                  <p className="mt-1 text-sm leading-5 text-sub">
                    {neighborhoodLocation(neighborhood)}
                  </p>
                  <p className="mt-1 text-xs font-medium leading-5 text-sub">
                    {memberCopy(neighborhood.memberCount)}
                    {neighborhood.pincode ? ` · ${neighborhood.pincode}` : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedNeighborhoodId !== neighborhood.id) {
                      setSelectedNeighborhoodId(neighborhood.id);
                      setProofError(null);
                      return;
                    }

                    void handleJoin(neighborhood.id);
                  }}
                  disabled={isJoining}
                  className="min-h-10 shrink-0 rounded bg-brand-primary px-4 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(181,90,42,0.24)] transition hover:-translate-y-0.5 hover:bg-brand-primary/85 focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-55"
                >
                  {isCurrentJoin ? "Joining…" : selectedNeighborhoodId === neighborhood.id ? "Verify and join" : "Select"}
                </button>
              </div>

              {selectedNeighborhoodId === neighborhood.id ? (
                <div className="mt-4 border-t border-main/[0.08] pt-4">
                  {/* Nielsen #6: keep verification options visible */}
                  <div className="grid grid-cols-3 gap-2" role="group" aria-label="Verification method">
                    {[
                      { label: "Pincode", value: "PINCODE" },
                      { label: "Location", value: "LOCATION" },
                      { label: "Invite", value: "INVITE_CODE" },
                    ].map((option) => {
                      const isActive = verificationMethod === option.value;

                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => {
                            setVerificationMethod(option.value as NeighborhoodVerificationMethod);
                            setProofError(null);
                          }}
                          className={`min-h-10 rounded px-3 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 ${
                            isActive
                              ? "bg-brand-primary text-white"
                              : "bg-surface text-sub ring-1 ring-main/[0.12] hover:bg-brand-primary/[0.08] hover:text-brand-primary"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  {verificationMethod === "PINCODE" ? (
                    <label className="mt-3 block">
                      <span className="sr-only">Home pincode</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        value={pincode}
                        onChange={(event) =>
                          setPincode(event.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="Home pincode"
                        className="min-h-11 w-full rounded bg-surface px-4 text-sm text-main ring-1 ring-main/[0.12] transition placeholder:text-sub focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
                      />
                    </label>
                  ) : null}

                  {verificationMethod === "LOCATION" ? (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm leading-6 text-sub" aria-live="polite">
                        {locationProof
                          ? `${locationProof.latitude.toFixed(5)}, ${locationProof.longitude.toFixed(5)}`
                          : "Current location needed"}
                      </p>
                      <button
                        type="button"
                        onClick={handleUseCurrentLocation}
                        disabled={isLocating || isJoining}
                        className="min-h-10 rounded bg-surface px-4 text-sm font-semibold text-main ring-1 ring-main/[0.12] transition hover:bg-brand-primary/[0.08] hover:text-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/40 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {isLocating ? "Locating…" : "Use current location"}
                      </button>
                    </div>
                  ) : null}

                  {verificationMethod === "INVITE_CODE" ? (
                    <label className="mt-3 block">
                      <span className="sr-only">Invite code</span>
                      <input
                        type="text"
                        value={inviteCode}
                        onChange={(event) => setInviteCode(event.target.value.slice(0, 80))}
                        placeholder="Invite code"
                        className="min-h-11 w-full rounded bg-surface px-4 text-sm uppercase text-main ring-1 ring-main/[0.12] transition placeholder:normal-case placeholder:text-sub focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
                      />
                    </label>
                  ) : null}

                  {/* Nielsen #9: proof error in warm clay tone */}
                  {proofError ? (
                    <div className="mt-2 rounded border border-clay/20 bg-clay/[0.06] px-3 py-2" role="alert">
                      <p className="text-xs font-semibold text-clay">{proofError}</p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
