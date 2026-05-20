import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type StoredAvatar = {
  url: string;
  /** Opaque key used by the provider for later deletion. */
  key: string;
};

/**
 * Minimal interface so you can swap in an S3-compatible adapter in production
 * without touching any other file.
 *
 * To add S3/R2 support: implement this interface, read credentials from env vars,
 * and replace the `avatarStorage` export at the bottom of this file.
 */
export type AvatarStorageProvider = {
  store(buffer: Buffer, mimeType: string): Promise<StoredAvatar>;
  remove(key: string): Promise<void>;
};

function mimeToExtension(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg": return ".jpg";
    case "image/png":  return ".png";
    case "image/webp": return ".webp";
    case "image/gif":  return ".gif";
    default:           return ".bin";
  }
}

/**
 * Stores avatars on the local filesystem and serves them at
 * `${API_PUBLIC_URL}/uploads/avatars/:filename`.
 *
 * This is the default provider. It works for local development and single-server
 * deployments. For production with multiple API instances or a CDN, swap this
 * for an S3-compatible provider — see the production README checklist.
 */
class LocalDiskStorage implements AvatarStorageProvider {
  private readonly dir: string;
  private readonly baseUrl: string;

  constructor(dir: string, baseUrl: string) {
    this.dir = dir;
    this.baseUrl = baseUrl;
    fs.mkdirSync(dir, { recursive: true });
  }

  async store(buffer: Buffer, mimeType: string): Promise<StoredAvatar> {
    const filename = `${crypto.randomUUID()}${mimeToExtension(mimeType)}`;
    await fs.promises.writeFile(path.join(this.dir, filename), buffer);
    return {
      url: `${this.baseUrl}/uploads/avatars/${filename}`,
      key: filename,
    };
  }

  async remove(key: string): Promise<void> {
    try {
      await fs.promises.unlink(path.join(this.dir, key));
    } catch {
      // File may already be gone — not an error.
    }
  }
}

const uploadDir =
  process.env.AVATAR_UPLOAD_DIR ??
  path.join(process.cwd(), "uploads", "avatars");

const apiPublicUrl =
  (process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? "4000"}`).replace(/\/$/, "");

export const avatarStorage: AvatarStorageProvider = new LocalDiskStorage(uploadDir, apiPublicUrl);

/** Extracts the storage key from a locally-stored avatar URL, or null for external URLs. */
export function localAvatarKey(url: string | null): string | null {
  if (!url) return null;
  const prefix = `${apiPublicUrl}/uploads/avatars/`;
  return url.startsWith(prefix) ? url.slice(prefix.length) : null;
}
