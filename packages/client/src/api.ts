import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

declare module "axios" {
  export interface AxiosRequestConfig {
    /**
     * Opt out of attaching Authorization and token-refresh handling.
     * Use this for login/OTP endpoints and any public endpoint.
     */
    skipAuth?: boolean;
    _padosanRetry?: boolean;
  }
}

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType?: "Bearer" | string;
  accessTokenExpiresInSeconds?: number;
  refreshTokenExpiresInSeconds?: number;
};

export type TokenStorage = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem(key: string): void | Promise<void>;
};

export type ApiClientOptions = {
  /**
   * Use the API root as baseURL, for example:
   * - Web dev: http://localhost:4000/api
   * - Expo dev on device: http://192.168.1.10:4000/api
   * - Production: https://api.padosan.in/api
   */
  baseURL?: string;
  timeoutMs?: number;
  tokenStorage?: TokenStorage;
  refreshPath?: string;
  onSessionExpired?: () => void | Promise<void>;
};

type AuthResponse = {
  tokens: AuthTokens;
};

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  skipAuth?: boolean;
  _padosanRetry?: boolean;
};

const ACCESS_TOKEN_KEY = "padosan.auth.accessToken";
const REFRESH_TOKEN_KEY = "padosan.auth.refreshToken";
const TOKEN_TYPE_KEY = "padosan.auth.tokenType";
const DEVICE_ID_KEY = "padosan.device.id";

let tokenCache: AuthTokens | null = null;
let tokenStorage: TokenStorage | null = null;
let hasLoadedStorage = false;
let refreshPromise: Promise<AuthTokens> | null = null;
let refreshPath = "/auth/refresh";
let onSessionExpired: (() => void | Promise<void>) | null = null;
let deviceIdCache: string | null = null;

export const api: AxiosInstance = axios.create({
  baseURL: "/api",
  timeout: 15_000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

const refreshApi = axios.create({
  baseURL: "/api",
  timeout: 15_000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

export async function configureApiClient(options: ApiClientOptions = {}) {
  if (options.baseURL) {
    api.defaults.baseURL = options.baseURL;
    refreshApi.defaults.baseURL = options.baseURL;
  }

  if (options.timeoutMs) {
    api.defaults.timeout = options.timeoutMs;
    refreshApi.defaults.timeout = options.timeoutMs;
  }

  if (options.refreshPath) {
    refreshPath = options.refreshPath;
  }

  if (options.onSessionExpired) {
    onSessionExpired = options.onSessionExpired;
  }

  if (options.tokenStorage) {
    tokenStorage = options.tokenStorage;
    hasLoadedStorage = false;
    await ensureDeviceId();
    await loadAuthTokensFromStorage();
  }
}

export function getAuthTokens() {
  return tokenCache;
}

export function getDeviceId() {
  return deviceIdCache;
}

export async function setAuthTokens(tokens: AuthTokens) {
  tokenCache = {
    ...tokens,
    tokenType: tokens.tokenType ?? "Bearer",
  };

  if (!tokenStorage) {
    return;
  }

  await Promise.all([
    tokenStorage.setItem(ACCESS_TOKEN_KEY, tokenCache.accessToken),
    tokenStorage.setItem(REFRESH_TOKEN_KEY, tokenCache.refreshToken),
    tokenStorage.setItem(TOKEN_TYPE_KEY, tokenCache.tokenType ?? "Bearer"),
  ]);
}

export async function clearAuthTokens() {
  tokenCache = null;
  hasLoadedStorage = Boolean(tokenStorage);

  if (!tokenStorage) {
    return;
  }

  await Promise.all([
    tokenStorage.removeItem(ACCESS_TOKEN_KEY),
    tokenStorage.removeItem(REFRESH_TOKEN_KEY),
    tokenStorage.removeItem(TOKEN_TYPE_KEY),
  ]);
}

export async function loadAuthTokensFromStorage() {
  if (!tokenStorage) {
    hasLoadedStorage = true;
    return tokenCache;
  }

  if (hasLoadedStorage) {
    return tokenCache;
  }

  hasLoadedStorage = true;

  const [accessToken, refreshToken, tokenType] = await Promise.all([
    tokenStorage.getItem(ACCESS_TOKEN_KEY),
    tokenStorage.getItem(REFRESH_TOKEN_KEY),
    tokenStorage.getItem(TOKEN_TYPE_KEY),
  ]);

  if (!accessToken || !refreshToken) {
    tokenCache = null;
    return null;
  }

  tokenCache = {
    accessToken,
    refreshToken,
    tokenType: tokenType ?? "Bearer",
  };

  return tokenCache;
}

async function ensureTokensLoaded() {
  if (!hasLoadedStorage) {
    await loadAuthTokensFromStorage();
  }

  return tokenCache;
}

function generateDeviceId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `device-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function applyDeviceIdHeader(deviceId: string) {
  api.defaults.headers.common["X-Device-ID"] = deviceId;
  refreshApi.defaults.headers.common["X-Device-ID"] = deviceId;
}

async function ensureDeviceId() {
  if (deviceIdCache) {
    applyDeviceIdHeader(deviceIdCache);
    return deviceIdCache;
  }

  if (!tokenStorage) {
    deviceIdCache = generateDeviceId();
    applyDeviceIdHeader(deviceIdCache);
    return deviceIdCache;
  }

  const existingDeviceId = await tokenStorage.getItem(DEVICE_ID_KEY);
  const validExistingDeviceId =
    existingDeviceId && /^[a-zA-Z0-9._:-]{16,128}$/.test(existingDeviceId);

  deviceIdCache = validExistingDeviceId ? existingDeviceId : generateDeviceId();

  if (!validExistingDeviceId) {
    await tokenStorage.setItem(DEVICE_ID_KEY, deviceIdCache);
  }

  applyDeviceIdHeader(deviceIdCache);
  return deviceIdCache;
}

function applyAuthorizationHeader(config: InternalAxiosRequestConfig | AxiosRequestConfig, tokens: AuthTokens) {
  const headers =
    config.headers instanceof AxiosHeaders
      ? config.headers
      : new AxiosHeaders(config.headers as Record<string, string>);

  headers.set("Authorization", `${tokens.tokenType ?? "Bearer"} ${tokens.accessToken}`);
  config.headers = headers;
}

function isRefreshRequest(config: AxiosRequestConfig) {
  const url = config.url ?? "";
  return url === refreshPath || url.endsWith(refreshPath);
}

async function notifySessionExpired() {
  await clearAuthTokens();
  await onSessionExpired?.();
}

export async function refreshAuthTokens() {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const tokens = await ensureTokensLoaded();

    if (!tokens?.refreshToken) {
      await notifySessionExpired();
      throw new Error("No refresh token is available.");
    }

    try {
      const response = await refreshApi.post<AuthResponse>(
        refreshPath,
        { refreshToken: tokens.refreshToken },
        { skipAuth: true },
      );

      await setAuthTokens(response.data.tokens);
      return response.data.tokens;
    } catch (error) {
      await notifySessionExpired();
      throw error;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function revokeCurrentAuthSession() {
  await api.post("/auth/logout");
}

api.interceptors.request.use(async (config) => {
  if (config.skipAuth) {
    return config;
  }

  await ensureDeviceId();
  const tokens = await ensureTokensLoaded();

  if (tokens?.accessToken) {
    applyAuthorizationHeader(config, tokens);
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableRequestConfig | undefined;

    if (
      error.response?.status !== 401 ||
      !originalRequest ||
      originalRequest._padosanRetry ||
      originalRequest.skipAuth ||
      isRefreshRequest(originalRequest)
    ) {
      throw error;
    }

    originalRequest._padosanRetry = true;

    const tokens = await refreshAuthTokens();
    applyAuthorizationHeader(originalRequest, tokens);

    return api(originalRequest);
  },
);

export function getApiErrorMessage(error: unknown, fallback = "Something went wrong.") {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { error?: { message?: string }; message?: string }
      | undefined;

    return data?.error?.message ?? data?.message ?? error.message ?? fallback;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}
