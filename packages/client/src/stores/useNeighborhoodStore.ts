import { create } from "zustand";

import { api, getApiErrorMessage } from "../api";
import {
  useAuthStore,
  type AuthUser,
  type NeighborhoodSummary,
  type NeighborhoodVerificationMethod,
} from "./useAuthStore";

export type NeighborhoodSearchResult = NeighborhoodSummary & {
  memberCount: number;
};

type NeighborhoodListResponse = {
  items: NeighborhoodSearchResult[];
};

type JoinNeighborhoodResponse = {
  user: AuthUser;
  neighborhood: NeighborhoodSummary;
};

type JoinNeighborhoodInput =
  | {
      verificationMethod: Extract<NeighborhoodVerificationMethod, "PINCODE">;
      pincode: string;
    }
  | {
      verificationMethod: Extract<NeighborhoodVerificationMethod, "LOCATION">;
      latitude: number;
      longitude: number;
    }
  | {
      verificationMethod: Extract<NeighborhoodVerificationMethod, "INVITE_CODE">;
      inviteCode: string;
    };

type NeighborhoodState = {
  items: NeighborhoodSearchResult[];
  query: string;
  isLoading: boolean;
  isJoining: boolean;
  joinedNeighborhoodId: string | null;
  error: string | null;
  searchNeighborhoods: (query?: string) => Promise<NeighborhoodSearchResult[]>;
  joinNeighborhood: (neighborhoodId: string, input: JoinNeighborhoodInput) => Promise<AuthUser>;
  clear: () => void;
};

export const useNeighborhoodStore = create<NeighborhoodState>((set) => ({
  items: [],
  query: "",
  isLoading: false,
  isJoining: false,
  joinedNeighborhoodId: null,
  error: null,

  searchNeighborhoods: async (query = "") => {
    const normalizedQuery = query.trim();

    set({
      query: normalizedQuery,
      isLoading: true,
      error: null,
    });

    try {
      const response = await api.get<NeighborhoodListResponse>("/neighborhoods", {
        params: {
          ...(normalizedQuery ? { q: normalizedQuery } : {}),
        },
      });

      set({
        items: response.data.items,
        isLoading: false,
        error: null,
      });

      return response.data.items;
    } catch (error) {
      set({
        isLoading: false,
        error: getApiErrorMessage(error, "Could not load neighborhoods."),
      });
      throw error;
    }
  },

  joinNeighborhood: async (neighborhoodId, input) => {
    set({
      isJoining: true,
      joinedNeighborhoodId: neighborhoodId,
      error: null,
    });

    try {
      const response = await api.post<JoinNeighborhoodResponse>(
        `/neighborhoods/${neighborhoodId}/join`,
        input,
      );

      useAuthStore.getState().setUser(response.data.user);

      set({
        isJoining: false,
        joinedNeighborhoodId: null,
        error: null,
      });

      return response.data.user;
    } catch (error) {
      set({
        isJoining: false,
        joinedNeighborhoodId: null,
        error: getApiErrorMessage(error, "Could not join this neighborhood."),
      });
      throw error;
    }
  },

  clear: () => {
    set({
      items: [],
      query: "",
      isLoading: false,
      isJoining: false,
      joinedNeighborhoodId: null,
      error: null,
    });
  },
}));
