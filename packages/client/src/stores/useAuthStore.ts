import { create } from "zustand";

import {
  api,
  clearAuthTokens,
  getApiErrorMessage,
  getAuthTokens,
  loadAuthTokensFromStorage,
  refreshAuthTokens,
  revokeCurrentAuthSession,
  setAuthTokens,
  type AuthTokens,
} from "../api";

export type AuthUser = {
  id: string;
  phone: string;
  name: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  neighborhoodId: string | null;
  neighborhoodVerifiedAt: string | null;
  neighborhoodVerificationMethod: NeighborhoodVerificationMethod | null;
  neighborhood: NeighborhoodSummary | null;
  role: string;
  createdAt: string;
};

export type NeighborhoodVerificationMethod = "PINCODE" | "LOCATION" | "INVITE_CODE";

export type NeighborhoodSummary = {
  id: string;
  name: string;
  slug: string;
  city: string;
  district: string | null;
  state: string;
  country: string;
  pincode: string | null;
  centerLat: number | null;
  centerLng: number | null;
};

export type OtpChannel = "SMS" | "WHATSAPP";

type AuthResponse = {
  user: AuthUser;
  tokens: AuthTokens;
};

type MeResponse = {
  user: AuthUser;
};

type OtpRequestResponse = {
  message: string;
  expiresInSeconds?: number;
  retryAfterSeconds?: number;
};

export type UpdateProfileInput = {
  name?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
};

type AuthStatus =
  | "idle"
  | "hydrating"
  | "requesting_otp"
  | "verifying_otp"
  | "authenticated"
  | "unauthenticated";

type OtpState = {
  phone: string | null;
  expiresAt: number | null;
  retryAfterSeconds: number | null;
};

type AuthState = {
  user: AuthUser | null;
  status: AuthStatus;
  isHydrated: boolean;
  isLoading: boolean;
  error: string | null;
  otp: OtpState;
  hydrate: () => Promise<void>;
  requestOtp: (phone: string, channel?: OtpChannel) => Promise<void>;
  verifyOtp: (phone: string, otp: string) => Promise<AuthUser>;
  refreshSession: () => Promise<AuthUser | null>;
  fetchMe: () => Promise<AuthUser | null>;
  updateProfile: (input: UpdateProfileInput) => Promise<AuthUser>;
  uploadAvatar: (file: File) => Promise<AuthUser>;
  deleteAvatar: () => Promise<AuthUser>;
  requestPhoneChange: (phone: string, channel?: OtpChannel) => Promise<void>;
  verifyPhoneChange: (phone: string, otp: string) => Promise<AuthUser>;
  setUser: (user: AuthUser | null) => void;
  logout: () => Promise<void>;
};

const emptyOtpState: OtpState = {
  phone: null,
  expiresAt: null,
  retryAfterSeconds: null,
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  status: "idle",
  isHydrated: false,
  isLoading: false,
  error: null,
  otp: emptyOtpState,

  hydrate: async () => {
    if (get().isHydrated) {
      return;
    }

    set({ status: "hydrating", isLoading: true, error: null });

    const tokens = await loadAuthTokensFromStorage();

    if (!tokens?.accessToken) {
      set({
        user: null,
        status: "unauthenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });
      return;
    }

    try {
      const user = await get().fetchMe();
      set({
        user,
        status: user ? "authenticated" : "unauthenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });
    } catch {
      await clearAuthTokens();
      set({
        user: null,
        status: "unauthenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });
    }
  },

  requestOtp: async (phone, channel = "SMS") => {
    set({
      status: "requesting_otp",
      isLoading: true,
      error: null,
      otp: {
        phone,
        expiresAt: null,
        retryAfterSeconds: null,
      },
    });

    try {
      const response = await api.post<OtpRequestResponse>(
        "/auth/otp/request",
        { phone, channel },
        { skipAuth: true },
      );

      const expiresAt = response.data.expiresInSeconds
        ? Date.now() + response.data.expiresInSeconds * 1000
        : null;

      set({
        status: "unauthenticated",
        isLoading: false,
        error: null,
        otp: {
          phone,
          expiresAt,
          retryAfterSeconds: response.data.retryAfterSeconds ?? null,
        },
      });
    } catch (error) {
      set({
        status: "unauthenticated",
        isLoading: false,
        error: getApiErrorMessage(error, "Could not send OTP."),
      });
      throw error;
    }
  },

  verifyOtp: async (phone, otp) => {
    set({ status: "verifying_otp", isLoading: true, error: null });

    try {
      const response = await api.post<AuthResponse>(
        "/auth/otp/verify",
        { phone, otp },
        { skipAuth: true },
      );

      await setAuthTokens(response.data.tokens);

      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
        otp: emptyOtpState,
      });

      return response.data.user;
    } catch (error) {
      set({
        user: null,
        status: "unauthenticated",
        isLoading: false,
        error: getApiErrorMessage(error, "OTP verification failed."),
      });
      throw error;
    }
  },

  refreshSession: async () => {
    try {
      await refreshAuthTokens();
      return await get().fetchMe();
    } catch (error) {
      await clearAuthTokens();
      set({
        user: null,
        status: "unauthenticated",
        isHydrated: true,
        isLoading: false,
        error: getApiErrorMessage(error, "Session expired."),
      });
      return null;
    }
  },

  fetchMe: async () => {
    try {
      const response = await api.get<MeResponse>("/auth/me");
      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        error: null,
      });
      return response.data.user;
    } catch (error) {
      set({
        user: null,
        status: "unauthenticated",
        error: getApiErrorMessage(error, "Could not load session."),
      });
      throw error;
    }
  },

  updateProfile: async (input) => {
    set({ isLoading: true, error: null });

    try {
      const response = await api.patch<MeResponse>("/auth/me", input);

      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });

      return response.data.user;
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Could not update profile."),
      });
      throw error;
    }
  },

  uploadAvatar: async (file) => {
    set({ isLoading: true, error: null });

    const formData = new FormData();
    formData.append("avatar", file);

    try {
      const response = await api.post<MeResponse>("/auth/me/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });

      return response.data.user;
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Could not upload photo."),
      });
      throw error;
    }
  },

  deleteAvatar: async () => {
    set({ isLoading: true, error: null });

    try {
      const response = await api.delete<MeResponse>("/auth/me/avatar");

      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
      });

      return response.data.user;
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Could not remove photo."),
      });
      throw error;
    }
  },

  requestPhoneChange: async (phone, channel = "SMS") => {
    set({ isLoading: true, error: null });

    try {
      const response = await api.post<OtpRequestResponse>("/auth/phone-change/request", {
        phone,
        channel,
      });

      set((state) => ({
        isLoading: false,
        error: null,
        otp: {
          phone,
          expiresAt: response.data.expiresInSeconds
            ? Date.now() + response.data.expiresInSeconds * 1000
            : state.otp.expiresAt,
          retryAfterSeconds: response.data.retryAfterSeconds ?? null,
        },
      }));
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Could not send phone change OTP."),
      });
      throw error;
    }
  },

  verifyPhoneChange: async (phone, otp) => {
    set({ isLoading: true, error: null });

    try {
      const response = await api.post<MeResponse>("/auth/phone-change/verify", { phone, otp });

      set({
        user: response.data.user,
        status: "authenticated",
        isHydrated: true,
        isLoading: false,
        error: null,
        otp: emptyOtpState,
      });

      return response.data.user;
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Phone verification failed."),
      });
      throw error;
    }
  },

  setUser: (user) => {
    set({
      user,
      status: user ? "authenticated" : "unauthenticated",
      isHydrated: true,
    });
  },

  logout: async () => {
    try {
      if (getAuthTokens()?.accessToken) {
        await revokeCurrentAuthSession();
      }
    } catch {
      // Local logout must still complete if the server session is already gone.
    }

    await clearAuthTokens();
    set({
      user: null,
      status: "unauthenticated",
      isHydrated: true,
      isLoading: false,
      error: null,
      otp: emptyOtpState,
    });
  },
}));
